from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db, get_db
from app.feature_flags import require_feature, require_synthetic_test_identity

router = APIRouter(prefix="/api/clinic-pad", tags=["clinic pad"])


class ClinicPadSessionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    consent_notice_version: str = Field(min_length=1, max_length=40)


def _require_consent(db: Session, subject_uid: str, notice_version: str) -> None:
    active = db.execute(
        text(
            """
            SELECT notice_version FROM customer_consents
            WHERE subject_uid = :subject_uid
              AND purpose = 'clinic_pad'
              AND consented IS TRUE AND revoked_at IS NULL
            """
        ),
        {"subject_uid": subject_uid},
    ).first()
    if active is None:
        raise HTTPException(status_code=403, detail="Active clinic pad consent is required.")
    if active.notice_version != notice_version:
        raise HTTPException(status_code=409, detail="Clinic pad consent notice changed; review and consent again.")


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def create_clinic_pad_session(
    body: ClinicPadSessionInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("clinic_pad")
    require_synthetic_test_identity(user)
    _require_consent(db, user.uid, body.consent_notice_version)
    code = secrets.token_urlsafe(32)
    code_hash = hashlib.sha256(code.encode("ascii")).hexdigest()
    session_id = uuid4()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    db.execute(
        text(
            """
            INSERT INTO clinic_pad_sessions
                (id, subject_uid, code_hash, consent_notice_version, expires_at)
            VALUES (:id, :subject_uid, :code_hash, :notice_version, :expires_at)
            """
        ),
        {
            "id": session_id,
            "subject_uid": user.uid,
            "code_hash": code_hash,
            "notice_version": body.consent_notice_version,
            "expires_at": expires_at,
        },
    )
    db.commit()
    return {
        "session_id": str(session_id),
        "share_code": code,
        "expires_at": expires_at.isoformat(),
        "prescription_issued": False,
        "disclaimer": "Synthetic QR flow only. It does not contain patient details or create a valid prescription.",
    }


@router.get("/resolve/{share_code}")
def resolve_clinic_pad_code(
    share_code: str,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_feature("clinic_pad")
    if len(share_code) > 128:
        raise HTTPException(status_code=404, detail="Clinic pad code not found.")
    code_hash = hashlib.sha256(share_code.encode("utf-8")).hexdigest()
    db.execute(
        text("SELECT set_config('app.clinic_pad_code_hash', :code_hash, true)"),
        {"code_hash": code_hash},
    )
    row = db.execute(
        text(
            """
            SELECT status, expires_at
            FROM clinic_pad_sessions
            WHERE code_hash = :code_hash
            """
        ),
        {"code_hash": code_hash},
    ).first()
    if row is None or row.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=404, detail="Clinic pad code not found or expired.")
    return {
        "status": row.status,
        "patient_details_available": False,
        "prescription_issued": False,
        "disclaimer": "This synthetic code is not a prescription and does not authorize dispensing.",
    }
