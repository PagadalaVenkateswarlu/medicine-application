from __future__ import annotations

import json
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity
from app.services.lab_report_parser import (
    LabReportParseError,
    extract_pdf_text,
    normalize_biomarkers,
    parse_biomarker_lines,
    synthetic_biomarker_fixture,
)
from app.services.provider_adapters import ProviderUnavailable, adapter_mode, post_provider_json

router = APIRouter(tags=["ABDM and laboratory services"])
MAX_PDF_BYTES = 10 * 1024 * 1024


class AbdmConsentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    purpose: Literal["care_coordination", "lab_results", "medication_history"]
    idempotency_key: str = Field(min_length=8, max_length=128)
    consent_notice_version: str = Field(min_length=1, max_length=40)


class LabBookingInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider_code: str = Field(min_length=1, max_length=80)
    idempotency_key: str = Field(min_length=8, max_length=128)
    test_codes: list[str] = Field(min_length=1, max_length=20)
    postal_code: str = Field(min_length=5, max_length=12)
    consent_notice_version: str = Field(min_length=1, max_length=40)


def _require_consent(
    db: Session,
    subject_uid: str,
    purpose: str,
    notice_version: str | None = None,
) -> None:
    record = db.execute(
        text(
            """
            SELECT notice_version FROM customer_consents
            WHERE subject_uid = :subject_uid
              AND purpose = :purpose
              AND consented IS TRUE
              AND revoked_at IS NULL
            """
        ),
        {"subject_uid": subject_uid, "purpose": purpose},
    ).first()
    if record is None:
        raise HTTPException(status_code=403, detail=f"Active {purpose.replace('_', ' ')} consent is required.")
    if notice_version is not None and record.notice_version != notice_version:
        raise HTTPException(
            status_code=409,
            detail=f"{purpose.replace('_', ' ').capitalize()} consent notice changed; review and consent again.",
        )


@router.post("/api/abdm/consents", status_code=status.HTTP_201_CREATED)
def create_abdm_consent_request(
    body: AbdmConsentInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("abdm_health_vault")
    _require_consent(db, user.uid, "abdm_health_vault", body.consent_notice_version)
    purpose = body.purpose.strip()
    if not purpose:
        raise HTTPException(status_code=422, detail="A consent purpose is required.")
    mode = adapter_mode("abdm")
    if mode == "disabled":
        raise HTTPException(status_code=503, detail="The ABDM gateway adapter is not configured.")
    if mode == "synthetic":
        require_synthetic_test_identity(user)
    prior = db.execute(
        text(
            """
            SELECT id::text, status, purpose, consent_notice_version
            FROM abdm_consent_requests
            WHERE subject_uid = :subject_uid AND idempotency_key = :idempotency_key
            """
        ),
        {"subject_uid": user.uid, "idempotency_key": body.idempotency_key},
    ).first()
    if prior is not None and prior.purpose != body.purpose:
        raise HTTPException(status_code=409, detail="This idempotency key is already associated with a different consent purpose.")
    if prior is not None and prior.consent_notice_version != body.consent_notice_version:
        raise HTTPException(status_code=409, detail="This idempotency key is already associated with a different consent notice.")
    if prior is not None and prior.status in {"pending_provider", "synthetic_preview"}:
        db.commit()
        return {
            "request_id": prior.id,
            "status": prior.status,
            "abha_id_requested": False,
            "idempotent_replay": True,
            "disclaimer": "No ABHA identifier or health record was accessed by this request.",
        }
    if prior is not None and prior.status == "processing":
        raise HTTPException(status_code=409, detail="This ABDM consent request is already processing.")
    if prior is not None and prior.status not in {"failed"}:
        raise HTTPException(status_code=409, detail="This idempotency key cannot be reused.")

    request_id = UUID(prior.id) if prior is not None else uuid4()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    if mode == "provider":
        if prior is None:
            db.execute(
                text(
                    """
                    INSERT INTO abdm_consent_requests
                        (id, subject_uid, purpose, idempotency_key, consent_notice_version, status, expires_at)
                    VALUES (:id, :subject_uid, :purpose, :idempotency_key, :notice_version, 'processing', :expires_at)
                    """
                ),
                {
                    "id": request_id,
                    "subject_uid": user.uid,
                    "purpose": body.purpose,
                    "idempotency_key": body.idempotency_key,
                    "notice_version": body.consent_notice_version,
                    "expires_at": expires_at,
                },
            )
            db.commit()
        else:
            db.execute(
                text("UPDATE abdm_consent_requests SET status = 'processing' WHERE id = :id"),
                {"id": request_id},
            )
            db.commit()
        try:
            result = post_provider_json(
                "abdm",
                {
                    "request_id": str(request_id),
                    "idempotency_key": body.idempotency_key,
                    "purpose": body.purpose,
                    "expires_at": expires_at.isoformat(),
                },
            )
        except ProviderUnavailable as error:
            db.execute(
                text("UPDATE abdm_consent_requests SET status = 'failed' WHERE id = :id"),
                {"id": request_id},
            )
            db.commit()
            raise HTTPException(status_code=503, detail=str(error)) from error
        if result.get("accepted") is not True:
            db.execute(
                text("UPDATE abdm_consent_requests SET status = 'failed' WHERE id = :id"),
                {"id": request_id},
            )
            db.commit()
            raise HTTPException(status_code=502, detail="The configured ABDM gateway did not accept the consent request.")
        request_status = "pending_provider"
    else:
        request_status = "synthetic_preview"
        if prior is None:
            db.execute(
                text(
                    """
                    INSERT INTO abdm_consent_requests
                        (id, subject_uid, purpose, idempotency_key, consent_notice_version, status, expires_at)
                    VALUES (:id, :subject_uid, :purpose, :idempotency_key, :notice_version, :status, :expires_at)
                    """
                ),
                {
                    "id": request_id,
                    "subject_uid": user.uid,
                    "purpose": body.purpose,
                    "idempotency_key": body.idempotency_key,
                    "notice_version": body.consent_notice_version,
                    "status": request_status,
                    "expires_at": expires_at,
                },
            )
        else:
            db.execute(
                text("UPDATE abdm_consent_requests SET status = :status WHERE id = :id"),
                {"status": request_status, "id": request_id},
            )
    if mode == "provider":
        db.execute(
            text("UPDATE abdm_consent_requests SET status = :status WHERE id = :id"),
            {"status": request_status, "id": request_id},
        )
    db.commit()
    return {
        "request_id": str(request_id),
        "status": request_status,
        "expires_at": expires_at.isoformat(),
        "abha_id_requested": False,
        "idempotent_replay": False,
        "disclaimer": "No ABHA identifier or health record was accessed by this request.",
    }


@router.post("/api/labs/bookings", status_code=status.HTTP_201_CREATED)
def create_lab_booking(
    body: LabBookingInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("lab_requests")
    _require_consent(db, user.uid, "lab_booking", body.consent_notice_version)
    provider_code = body.provider_code.strip().lower()
    test_codes = [item.strip() for item in body.test_codes]
    if (
        not provider_code
        or any(not (char.isalnum() or char in "-_.") for char in provider_code)
        or any(not item or len(item) > 80 for item in test_codes)
        or not re.fullmatch(r"[A-Za-z0-9 -]{5,12}", body.postal_code.strip())
    ):
        raise HTTPException(status_code=422, detail="Lab booking details are invalid.")
    mode = adapter_mode("lab")
    if mode == "disabled":
        raise HTTPException(status_code=503, detail="No laboratory booking provider is configured.")
    prior = db.execute(
        text(
            """
            SELECT id::text, status, request_enc, consent_notice_version
            FROM lab_bookings
            WHERE subject_uid = :subject_uid AND idempotency_key = :idempotency_key
            """
        ),
        {"subject_uid": user.uid, "idempotency_key": body.idempotency_key},
    ).first()
    if prior is not None and prior.consent_notice_version != body.consent_notice_version:
        raise HTTPException(status_code=409, detail="This idempotency key is already associated with a different consent notice.")
    if prior is not None and prior.status in {"requested", "synthetic_preview"}:
        db.commit()
        return {
            "booking_id": prior.id,
            "status": prior.status,
            "booking_confirmed": prior.status == "requested",
            "idempotent_replay": True,
        }
    if prior is not None and prior.status == "processing":
        raise HTTPException(status_code=409, detail="This lab booking request is already processing.")
    if prior is not None and prior.status not in {"failed"}:
        raise HTTPException(status_code=409, detail="This idempotency key cannot be reused for a new lab booking.")

    booking_id = UUID(prior.id) if prior is not None else uuid4()
    postal_code = body.postal_code.strip()
    request_payload = {
        "provider_code": provider_code,
        "test_codes": test_codes,
        "postal_code": postal_code,
    }
    request_json = json.dumps(request_payload, sort_keys=True, separators=(",", ":"))
    encrypted_request = field_encryptor.encrypt_field(request_json)
    if prior is not None and field_encryptor.decrypt_field(prior.request_enc) != request_json:
        raise HTTPException(status_code=409, detail="This idempotency key is already associated with different booking details.")
    if mode == "synthetic":
        require_synthetic_test_identity(user)
        booking_status = "synthetic_preview"
        if prior is None:
            db.execute(
                text(
                    """
                    INSERT INTO lab_bookings
                        (id, subject_uid, provider_code, idempotency_key,
                         consent_notice_version, status, request_enc)
                    VALUES (:id, :subject_uid, :provider_code, :idempotency_key,
                            :notice_version, :status, :request_enc)
                    """
                ),
                {
                    "id": booking_id,
                    "subject_uid": user.uid,
                    "provider_code": provider_code,
                    "idempotency_key": body.idempotency_key,
                    "notice_version": body.consent_notice_version,
                    "status": booking_status,
                    "request_enc": encrypted_request,
                },
            )
        else:
            db.execute(
                text(
                    """
                    UPDATE lab_bookings
                    SET status = :status, request_enc = :request_enc
                    WHERE id = :id AND subject_uid = :subject_uid
                    """
                ),
                {
                    "status": booking_status,
                    "request_enc": encrypted_request,
                    "id": booking_id,
                    "subject_uid": user.uid,
                },
            )
    else:
        if prior is None:
            db.execute(
                text(
                    """
                    INSERT INTO lab_bookings
                        (id, subject_uid, provider_code, idempotency_key,
                         consent_notice_version, status, request_enc)
                    VALUES (:id, :subject_uid, :provider_code, :idempotency_key,
                            :notice_version, 'processing', :request_enc)
                    """
                ),
                {
                    "id": booking_id,
                    "subject_uid": user.uid,
                    "provider_code": provider_code,
                    "idempotency_key": body.idempotency_key,
                    "notice_version": body.consent_notice_version,
                    "request_enc": encrypted_request,
                },
            )
            db.commit()
        else:
            db.execute(
                text(
                    """
                    UPDATE lab_bookings SET status = 'processing'
                    WHERE id = :id AND subject_uid = :subject_uid AND status = 'failed'
                    """
                ),
                {"id": booking_id, "subject_uid": user.uid},
            )
            db.commit()
        try:
            provider_result = post_provider_json(
                "lab",
                {
                    "booking_id": str(booking_id),
                    "idempotency_key": body.idempotency_key,
                    "provider_code": provider_code,
                    "test_codes": test_codes,
                    "postal_code": postal_code,
                },
            )
        except ProviderUnavailable as error:
            db.execute(
                text("UPDATE lab_bookings SET status = 'failed' WHERE id = :id"),
                {"id": booking_id},
            )
            db.commit()
            raise HTTPException(status_code=503, detail=str(error)) from error
        if provider_result.get("accepted") is not True:
            db.execute(
                text("UPDATE lab_bookings SET status = 'failed' WHERE id = :id"),
                {"id": booking_id},
            )
            db.commit()
            raise HTTPException(status_code=502, detail="The laboratory provider did not accept the booking.")
        booking_status = "requested"

    if mode != "synthetic":
        db.execute(
            text("UPDATE lab_bookings SET status = :status WHERE id = :id"),
            {"status": booking_status, "id": booking_id},
        )
    db.commit()
    return {
        "booking_id": str(booking_id),
        "status": booking_status,
        "booking_confirmed": booking_status == "requested",
        "idempotent_replay": False,
    }


@router.post("/api/labs/parse-report")
async def parse_lab_report(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("lab_requests")
    _require_consent(db, user.uid, "medical_reports")
    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    parser_mode = os.environ.get("LAB_PARSER_MODE")
    if parser_mode is None:
        parser_mode = "synthetic_biomarker" if environment == "development" else "local_pdf"
    parser_mode = parser_mode.strip().casefold()
    if parser_mode not in {"synthetic_biomarker", "local_pdf", "vertex_gemini", "disabled"}:
        raise HTTPException(
            status_code=503,
            detail="LAB_PARSER_MODE must be synthetic_biomarker, local_pdf, vertex_gemini, or disabled.",
        )
    if parser_mode == "disabled":
        raise HTTPException(status_code=503, detail="Laboratory report parsing is not configured.")
    if parser_mode == "vertex_gemini":
        raise HTTPException(status_code=503, detail="The Vertex Gemini laboratory adapter is not configured.")
    if parser_mode == "synthetic_biomarker":
        require_synthetic_test_identity(user)
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=415, detail="Upload a PDF laboratory report.")
    pdf_bytes = await file.read(MAX_PDF_BYTES + 1)
    if len(pdf_bytes) > MAX_PDF_BYTES:
        raise HTTPException(status_code=413, detail="PDF reports may not exceed 10 MB.")
    if not pdf_bytes.startswith(b"%PDF-"):
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid PDF.")
    if parser_mode == "synthetic_biomarker":
        structured_biomarkers = synthetic_biomarker_fixture()
    else:
        try:
            text_content = extract_pdf_text(pdf_bytes)
        except LabReportParseError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        structured_biomarkers = normalize_biomarkers(parse_biomarker_lines(text_content))
    if not structured_biomarkers:
        raise HTTPException(
            status_code=422,
            detail="No supported numeric biomarkers were found. Scanned PDFs require manual review.",
        )
    source = parser_mode
    record_id = uuid4()
    db.execute(
        text(
            """
            INSERT INTO patient_biomarkers (id, subject_uid, values_enc, source)
            VALUES (:id, :subject_uid, :values_enc, :source)
            """
        ),
        {
            "id": record_id,
            "subject_uid": user.uid,
            "values_enc": field_encryptor.encrypt_field(
                json.dumps(structured_biomarkers, sort_keys=True, separators=(",", ":"))
            ),
            "source": source,
        },
    )
    db.commit()
    cabinet_rows = db.execute(
        text(
            """
            SELECT medicine_name, normalized_salts
            FROM medicine_cabinet_items
            WHERE subject_uid = current_setting('app.user_id', true)
            """
        )
    ).mappings().all()
    active_names = {
        str(row["medicine_name"]).casefold()
        for row in cabinet_rows
    }
    active_salts = {
        str(salt.get("salt_name")).casefold()
        for row in cabinet_rows
        for salt in (row["normalized_salts"] if isinstance(row["normalized_salts"], list) else [])
        if isinstance(salt, dict) and salt.get("salt_name")
    }
    lab_monitoring_alerts: list[dict[str, str]] = []
    for needle, alert in (
        ("metformin", "Periodic HbA1c monitoring may be used to review diabetes care."),
        ("telmisartan", "Potassium and creatinine/eGFR monitoring may be considered for clinician review."),
        ("ramipril", "Potassium and creatinine/eGFR monitoring may be considered for clinician review."),
        ("enalapril", "Potassium and creatinine/eGFR monitoring may be considered for clinician review."),
        ("atorvastatin", "Liver function and lipid monitoring may be considered for clinician review."),
        ("rosuvastatin", "Liver function and lipid monitoring may be considered for clinician review."),
    ):
        if needle in active_names or needle in active_salts:
            lab_monitoring_alerts.append(
                {"salt_or_medicine": needle, "monitoring_note": alert}
            )
    return {
        "record_id": str(record_id),
        "biomarkers": structured_biomarkers,
        "lab_monitoring_alerts": lab_monitoring_alerts,
        "requires_human_verification": True,
        "confidence_score": 0.75 if lab_monitoring_alerts else 0.5,
        "source": source,
        "synthetic": parser_mode == "synthetic_biomarker",
        "clinical_interpretation": None,
        "disclaimer": (
            "These deterministic sample values are not extracted from the uploaded report and are not clinical advice."
            if parser_mode == "synthetic_biomarker"
            else "Values are transcribed only, not verified or interpreted. Confirm them with the laboratory or a clinician."
        ),
    }
