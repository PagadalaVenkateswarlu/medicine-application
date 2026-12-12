from __future__ import annotations

import base64
import binascii
import os
import re
import shutil
import subprocess
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity

router = APIRouter(prefix="/api/vision", tags=["vision scanner"])
MAX_IMAGE_BYTES = 8 * 1024 * 1024
ALLOWED_MEDIA_TYPES = {"image/jpeg", "image/png", "image/webp"}


class VisionScanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scan_type: Literal["prescription", "blister_pack"]
    media_type: str
    image_base64: str = Field(min_length=16, max_length=MAX_IMAGE_BYTES * 2)
    consent_notice_version: str = Field(min_length=1, max_length=40)


def _require_consent(db: Session, subject_uid: str, notice_version: str) -> None:
    record = db.execute(
        text(
            """
            SELECT notice_version FROM customer_consents
            WHERE subject_uid = :subject_uid
              AND purpose = 'vision_scanner'
              AND consented IS TRUE AND revoked_at IS NULL
            """
        ),
        {"subject_uid": subject_uid},
    ).first()
    if record is None:
        raise HTTPException(status_code=403, detail="Active vision scanner consent is required.")
    if record.notice_version != notice_version:
        raise HTTPException(status_code=409, detail="Vision scanner consent notice changed; review and consent again.")


def _cdsco_recall_check(db: Session, recognized_text: str) -> dict[str, object]:
    match = re.search(
        r"\b(?:batch(?:\s*(?:no\.?|number))?|lot)\s*(?:no\.?)?\s*[:#-]?\s*"
        r"([A-Z0-9][A-Z0-9/-]{2,29})\b",
        recognized_text,
        flags=re.IGNORECASE,
    )
    if match is None:
        return {"status": "batch_unreadable", "matches": []}
    batch_number = match.group(1).strip().upper()
    matches = db.execute(
        text(
            """
            SELECT drug_name, manufacturer, reason, alert_date
            FROM cdsco_recall_registry
            WHERE UPPER(TRIM(batch_number)) = :batch_number
            ORDER BY alert_date DESC
            LIMIT 5
            """
        ),
        {"batch_number": batch_number},
    ).mappings().all()
    return {
        "status": "match_found" if matches else "no_match_found",
        "batch_number": batch_number,
        "matches": [
            {
                "drug_name": row["drug_name"],
                "manufacturer": row["manufacturer"],
                "reason": row["reason"],
                "alert_date": row["alert_date"].isoformat(),
            }
            for row in matches
        ],
    }


@router.post("/scan")
def scan_image(
    body: VisionScanInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("vision_scanner")
    _require_consent(db, user.uid, body.consent_notice_version)
    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    mode = os.environ.get("VISION_SCANNER_MODE")
    if mode is None:
        mode = "synthetic_vlm" if environment == "development" else "disabled"
    mode = mode.strip().casefold()
    if mode == "synthetic":
        mode = "synthetic_vlm"
    if mode not in {"synthetic_vlm", "local_ocr", "vertex_gemini", "disabled"}:
        raise HTTPException(
            status_code=503,
            detail="VISION_SCANNER_MODE must be synthetic_vlm, local_ocr, vertex_gemini, or disabled.",
        )
    if mode == "disabled":
        raise HTTPException(status_code=503, detail="Vision scanning is not configured.")
    if mode == "vertex_gemini":
        raise HTTPException(status_code=503, detail="The Vertex Gemini vision adapter is not configured.")
    if mode == "synthetic_vlm":
        require_synthetic_test_identity(user)
    elif environment == "staging":
        require_synthetic_test_identity(user)
    if body.media_type not in ALLOWED_MEDIA_TYPES:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP image.")
    try:
        image_bytes = base64.b64decode(body.image_base64, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(status_code=422, detail="Image data is not valid base64.") from error
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Scanner images may not exceed 8 MB.")
    ocr_image = b""
    try:
        with Image.open(BytesIO(image_bytes)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise HTTPException(status_code=415, detail="Image format does not match an allowed type.")
            if (
                image.width > 4096
                or image.height > 4096
                or image.width * image.height > 16_000_000
            ):
                raise HTTPException(status_code=413, detail="Image dimensions are too large.")
            if mode == "local_ocr":
                normalized = BytesIO()
                image.convert("RGB").save(normalized, format="PNG")
                ocr_image = normalized.getvalue()
            else:
                image.verify()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=422, detail="The uploaded image could not be decoded.") from error

    if mode == "local_ocr":
        tesseract = shutil.which("tesseract")
        if not tesseract:
            raise HTTPException(status_code=503, detail="Local OCR is unavailable; install Tesseract on the API host.")
        try:
            result = subprocess.run(
                [tesseract, "stdin", "stdout", "-l", "eng", "--psm", "6"],
                input=ocr_image,
                capture_output=True,
                check=False,
                timeout=30,
            )
        except subprocess.TimeoutExpired as error:
            raise HTTPException(status_code=504, detail="Local OCR timed out; enter details manually.") from error
        if result.returncode != 0:
            raise HTTPException(status_code=422, detail="Local OCR could not read this image; ask a pharmacist to review it.")
        try:
            extracted_text = result.stdout.decode("utf-8").strip()[:10000]
        except UnicodeDecodeError as error:
            raise HTTPException(status_code=422, detail="Local OCR returned invalid text.") from error
        recall_check = _cdsco_recall_check(db, extracted_text)
        db.execute(
            text(
                """
                INSERT INTO customer_audit_events
                    (subject_uid, actor_uid, event_type, resource_type)
                VALUES (:subject_uid, :actor_uid, 'vision_scanner.local_ocr_requested', 'vision_scan')
                """
            ),
            {"subject_uid": user.uid, "actor_uid": user.uid},
        )
        db.commit()
        return {
            "status": "local_ocr",
            "mode": "local_ocr",
            "scan_type": body.scan_type,
            "recognized_text": extracted_text,
            "structured_extraction": {
                "medicine_name": None,
                "strength": None,
                "batch_number": recall_check.get("batch_number"),
                "expiry_date": None,
                "confidence": 0.0,
            },
            "recall_check": recall_check,
            "provider": "local_tesseract",
            "image_stored": False,
            "image_sent_to_provider": False,
            "requires_manual_confirmation": True,
            "disclaimer": "This is unverified OCR text, not an AI identification, diagnosis, substitution, or dispensing decision. Confirm the exact product with a pharmacist.",
        }

    return {
        "status": "synthetic_preview",
        "mode": "synthetic_vlm",
        "scan_type": body.scan_type,
        "structured_extraction": {
            "medicine_name": None,
            "strength": None,
            "batch_number": None,
            "expiry_date": None,
            "confidence": 0.0,
        },
        "recall_check": {
            "status": "not_checked",
            "matches": [],
        },
        "synthetic": True,
        "image_stored": False,
        "image_sent_to_provider": False,
        "requires_pharmacist_review": True,
        "disclaimer": "This deterministic synthetic VLM response is not derived from the uploaded image. It does not identify a medicine or check the CDSCO recall registry; do not use it to identify or dispense medicine.",
    }
