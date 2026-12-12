from __future__ import annotations

import os
import re
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity

router = APIRouter(prefix="/api/vision", tags=["pack verification"])
_GTIN_RE = re.compile(r"^\d{14}$")
_BATCH_RE = re.compile(r"^[A-Za-z0-9._/-]{1,100}$")
_SERIAL_RE = re.compile(r"^[A-Za-z0-9._/-]{1,80}$")
_DATE_RE = re.compile(r"^(?:\d{6}|\d{4}-\d{2}-\d{2})$")


class StripVerificationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gtin: str | None = Field(default=None, max_length=14)
    batch_number: str | None = Field(default=None, max_length=100)
    expiry_date: str | None = Field(default=None, max_length=10)
    serial_number: str | None = Field(default=None, max_length=80)
    gs1_data_matrix: str | None = Field(default=None, max_length=512)

    @field_validator("gtin", "batch_number", "expiry_date", "serial_number")
    @classmethod
    def strip_optional_metadata(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


def gs1_gtin_check_digit_valid(gtin: str) -> bool:
    if not _GTIN_RE.fullmatch(gtin):
        return False
    digits = [int(value) for value in gtin]
    weighted_sum = sum(
        digit * (3 if (len(digits) - index) % 2 == 0 else 1)
        for index, digit in enumerate(digits[:-1])
    )
    expected = (10 - weighted_sum % 10) % 10
    return digits[-1] == expected


def parse_gs1_data_matrix(value: str) -> dict[str, str]:
    normalized = value.removeprefix("]d2")
    result: dict[str, str] = {}
    chunks = normalized.replace("|", "\x1d").split("\x1d")
    for chunk in chunks:
        position = 0
        while position + 2 <= len(chunk):
            application_identifier = chunk[position : position + 2]
            if application_identifier == "01" and position + 16 <= len(chunk):
                gtin = chunk[position + 2 : position + 16]
                if gtin.isdigit():
                    result.setdefault("gtin", gtin)
                    position += 16
                    continue
            elif application_identifier == "17" and position + 8 <= len(chunk):
                expiry = chunk[position + 2 : position + 8]
                if expiry.isdigit():
                    result.setdefault("expiry_date", expiry)
                    position += 8
                    continue
            elif application_identifier == "10":
                batch = chunk[position + 2 :].strip()
                if batch:
                    result.setdefault("batch_number", batch)
                break
            elif application_identifier == "21":
                serial = chunk[position + 2 :].strip()
                if serial:
                    result.setdefault("serial_number", serial)
                break
            position += 1
    return result


def _expiry_is_valid(value: str | None) -> bool:
    if value is None or not _DATE_RE.fullmatch(value):
        return False
    try:
        if "-" in value:
            parsed = date.fromisoformat(value)
        else:
            year, month, day = int(value[:2]), int(value[2:4]), int(value[4:6])
            if not 1 <= month <= 12 or day > 31:
                return False
            year += 2000 if year < 80 else 1900
            if day == 0:
                month_end = date(year + (month // 12), (month % 12) + 1, 1)
                parsed = month_end.fromordinal(month_end.toordinal() - 1)
            else:
                parsed = date(year, month, day)
    except (ValueError, OverflowError):
        return False
    return parsed >= date.today()


@router.post("/verify-strip-authenticity")
def verify_strip_authenticity(
    body: StripVerificationInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("vision_scanner")
    mode = os.environ.get("ANTI_COUNTERFEIT_MODE", "synthetic_vision").strip().casefold()
    if mode != "synthetic_vision":
        raise HTTPException(
            status_code=503,
            detail="A live authorized anti-counterfeit vision provider is not configured.",
        )
    require_synthetic_test_identity(user)

    parsed = parse_gs1_data_matrix(body.gs1_data_matrix or "")
    metadata = {
        "gtin": body.gtin or parsed.get("gtin"),
        "batch_number": body.batch_number or parsed.get("batch_number"),
        "expiry_date": body.expiry_date or parsed.get("expiry_date"),
        "serial_number": body.serial_number or parsed.get("serial_number"),
    }
    batch = metadata["batch_number"]
    recall = None
    if batch and _BATCH_RE.fullmatch(batch):
        recall = db.execute(
            text(
                """
                SELECT drug_name, manufacturer, reason, alert_date
                FROM cdsco_recall_registry
                WHERE upper(batch_number) = upper(:batch_number)
                ORDER BY alert_date DESC
                LIMIT 1
                """
            ),
            {"batch_number": batch},
        ).mappings().first()

    gtin = metadata["gtin"]
    serial = metadata["serial_number"]
    format_valid = (
        isinstance(gtin, str)
        and gs1_gtin_check_digit_valid(gtin)
        and isinstance(batch, str)
        and bool(_BATCH_RE.fullmatch(batch))
        and isinstance(serial, str)
        and bool(_SERIAL_RE.fullmatch(serial))
        and _expiry_is_valid(metadata["expiry_date"])
    )
    if recall is not None:
        status = "RECALLED_BATCH_ALERT"
    elif format_valid:
        status = "VERIFIED_GS1_FORMAT"
    else:
        status = "UNVERIFIED_MANUAL_CHECK_REQUIRED"
    return {
        "authenticity_status": status,
        "mode": mode,
        "synthetic": True,
        "gs1_format_valid": format_valid,
        "recall_match": (
            {
                "drug_name": recall["drug_name"],
                "manufacturer": recall["manufacturer"],
                "reason": recall["reason"],
                "alert_date": recall["alert_date"].isoformat(),
            }
            if recall is not None
            else None
        ),
        "tamper_checklist": [
            "Compare the hologram alignment and print quality with an authorized pack reference.",
            "Check foil embossing, seal integrity, and signs of relabeling with a pharmacist.",
        ],
        "notice": (
            "Synthetic format and local recall-registry check only. A valid GS1 format does not prove authenticity; "
            "visual checks supplement, and do not replace, sourcing from an authorized distributor."
        ),
    }
