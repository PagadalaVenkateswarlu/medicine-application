from __future__ import annotations

import hashlib
import os
import re
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature
from app.jobs.erasure_worker import (
    ErasureExecutionConfigurationError,
    IdentityAccountDisableError,
    execute_dpdp_erasure,
)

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


@router.post("/api/privacy/self-erase")
def request_self_erasure(
    body: SelfErasureInput,
    response: Response,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("self_erasure")
    if body.confirmation != "ERASE MY ACCOUNT":
        raise HTTPException(
            status_code=422,
            detail='Type "ERASE MY ACCOUNT" to confirm this request.',
        )
    mode = os.environ.get("ERASURE_EXECUTION_MODE", "dry_run").strip().casefold()
    if mode not in {"dry_run", "enforce"}:
        raise HTTPException(
            status_code=503,
            detail="ERASURE_EXECUTION_MODE must be dry_run or enforce.",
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
    if existing is None and mode == "enforce":
        existing = db.execute(
            text(
                """
                SELECT id::text, status
                FROM customer_erasure_requests
                WHERE subject_uid = :subject_uid
                  AND status = 'completed'
                  AND identity_disable_status = 'pending'
                ORDER BY created_at DESC
                LIMIT 1
                """
            ),
            {"subject_uid": user.uid},
        ).first()
    request_id = existing.id if existing is not None else str(uuid4())
    if existing is None:
        db.execute(
            text(
                """
                INSERT INTO customer_erasure_requests (id, subject_uid)
                VALUES (:id, :subject_uid)
                ON CONFLICT (subject_uid) WHERE status = 'pending_policy_review'
                DO NOTHING
                """
            ),
            {"id": request_id, "subject_uid": user.uid},
        )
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
    try:
        result = execute_dpdp_erasure(
            db,
            user.uid,
            dry_run=mode == "dry_run",
        )
    except ErasureExecutionConfigurationError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except IdentityAccountDisableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    response.status_code = (
        status.HTTP_202_ACCEPTED if result["dry_run"] else status.HTTP_200_OK
    )
    result["erasure_completed"] = not bool(result["dry_run"])
    result["message"] = (
        "Dry run only. No account data was deleted; review the itemized counts and hash-chained receipt."
        if result["dry_run"]
        else "Eligible records were erased or anonymized and the Identity Platform account was disabled."
    )
    return result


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
