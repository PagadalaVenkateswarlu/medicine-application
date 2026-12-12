from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature

router = APIRouter(tags=["privacy and notifications"])


class SelfErasureInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    confirmation: str


class PushDeviceInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    device_id: str = Field(min_length=8, max_length=128)
    platform: str
    token: str = Field(min_length=16, max_length=4096)
    consent_confirmed: bool


@router.post("/api/privacy/self-erase", status_code=status.HTTP_202_ACCEPTED)
def request_self_erasure(
    body: SelfErasureInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("self_erasure")
    if body.confirmation != "ERASE MY ACCOUNT":
        raise HTTPException(
            status_code=422,
            detail='Type "ERASE MY ACCOUNT" to confirm this request.',
        )
    existing = db.execute(
        text(
            """
            SELECT id::text, status
            FROM customer_erasure_requests
            WHERE subject_uid = :subject_uid AND status = 'pending_policy_review'
            ORDER BY created_at DESC
            LIMIT 1
            """
        ),
        {"subject_uid": user.uid},
    ).first()
    if existing is not None:
        db.commit()
        return {
            "request_id": existing.id,
            "status": existing.status,
            "erasure_completed": False,
            "message": "Your request is recorded and awaiting approved retention-policy review.",
        }

    request_id = uuid4()
    inserted = db.execute(
        text(
            """
            INSERT INTO customer_erasure_requests (id, subject_uid)
            VALUES (:id, :subject_uid)
            ON CONFLICT (subject_uid) WHERE status = 'pending_policy_review'
            DO NOTHING
            RETURNING id::text
            """
        ),
        {"id": request_id, "subject_uid": user.uid},
    ).scalar_one_or_none()
    if inserted is None:
        existing_id = db.execute(
            text(
                """
                SELECT id::text FROM customer_erasure_requests
                WHERE subject_uid = :subject_uid AND status = 'pending_policy_review'
                ORDER BY created_at DESC LIMIT 1
                """
            ),
            {"subject_uid": user.uid},
        ).scalar_one()
        db.commit()
        return {
            "request_id": existing_id,
            "status": "pending_policy_review",
            "erasure_completed": False,
            "message": "Your request is recorded and awaiting approved retention-policy review.",
        }
    db.execute(
        text(
            """
            INSERT INTO customer_audit_events
                (subject_uid, actor_uid, event_type, resource_type, resource_id)
            VALUES (:subject_uid, :actor_uid, 'customer.erasure_requested',
                    'erasure_request', :resource_id)
            """
        ),
        {
            "subject_uid": user.uid,
            "actor_uid": user.uid,
            "resource_id": str(request_id),
        },
    )
    db.commit()
    return {
        "request_id": str(request_id),
        "status": "pending_policy_review",
        "erasure_completed": False,
        "message": "Your request is recorded. Eligible data will not be erased until retention rules and legally required records are reviewed.",
    }


@router.post("/api/push/devices", status_code=status.HTTP_201_CREATED)
def register_push_device(
    body: PushDeviceInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("push_notifications")
    if not body.consent_confirmed:
        raise HTTPException(status_code=403, detail="Explicit push-notification consent is required.")
    if body.platform not in {"ios", "android"}:
        raise HTTPException(status_code=422, detail="Platform must be ios or android.")
    if not re.fullmatch(r"[A-Za-z0-9._:-]{8,128}", body.device_id):
        raise HTTPException(status_code=422, detail="Device identifier is invalid.")
    active_consent = db.execute(
        text(
            """
            SELECT 1 FROM customer_consents
            WHERE subject_uid = :subject_uid
              AND purpose = 'push_notifications'
              AND consented IS TRUE AND revoked_at IS NULL
            """
        ),
        {"subject_uid": user.uid},
    ).first()
    if active_consent is None:
        raise HTTPException(status_code=403, detail="Active push notification consent is required.")
    encrypted_token = field_encryptor.encrypt_field(body.token)
    device_hash = hashlib.sha256(body.device_id.encode("utf-8")).hexdigest()
    db.execute(
        text(
            """
            INSERT INTO push_devices (id, subject_uid, device_id_hash, platform, token_enc)
            VALUES (:id, :subject_uid, :device_id_hash, :platform, :token_enc)
            ON CONFLICT (subject_uid, device_id_hash)
            DO UPDATE SET platform = EXCLUDED.platform,
                          token_enc = EXCLUDED.token_enc,
                          created_at = :created_at,
                          revoked_at = NULL
            """
        ),
        {
            "id": uuid4(),
            "subject_uid": user.uid,
            "device_id_hash": device_hash,
            "platform": body.platform,
            "token_enc": encrypted_token,
            "created_at": datetime.now(timezone.utc),
        },
    )
    db.commit()
    return {"registered": True, "device_id_hash": device_hash}


@router.delete("/api/push/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_push_device(
    device_id: str,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> None:
    if not re.fullmatch(r"[A-Za-z0-9._:-]{8,128}", device_id):
        raise HTTPException(status_code=422, detail="Device identifier is invalid.")
    device_hash = hashlib.sha256(device_id.encode("utf-8")).hexdigest()
    result = db.execute(
        text(
            """
            UPDATE push_devices SET revoked_at = :now
            WHERE subject_uid = :subject_uid
              AND device_id_hash = :device_id_hash
              AND revoked_at IS NULL
            """
        ),
        {
            "now": datetime.now(timezone.utc),
            "subject_uid": user.uid,
            "device_id_hash": device_hash,
        },
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Active push device not found.")
    db.commit()
