from __future__ import annotations

import binascii
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from google.api_core.exceptions import GoogleAPICallError
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity

router = APIRouter(prefix="/api/health", tags=["home vitals"])


class DeviceReadingInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    device_type: Literal["glucometer", "bp_monitor", "pulse_oximeter"]
    source: Literal["manual", "synthetic_ocr"] = "manual"
    recorded_at: datetime | None = None
    blood_glucose_mg_dl: float | None = Field(default=None, ge=20, le=1000)
    fasting_or_postprandial: Literal["fasting", "postprandial"] | None = None
    systolic_mmhg: int | None = Field(default=None, ge=40, le=300)
    diastolic_mmhg: int | None = Field(default=None, ge=20, le=200)
    pulse_bpm: int | None = Field(default=None, ge=20, le=250)
    spo2_pct: float | None = Field(default=None, ge=0, le=100)

    @model_validator(mode="after")
    def validate_device_fields(self) -> "DeviceReadingInput":
        supplied = {
            "blood_glucose_mg_dl": self.blood_glucose_mg_dl,
            "fasting_or_postprandial": self.fasting_or_postprandial,
            "systolic_mmhg": self.systolic_mmhg,
            "diastolic_mmhg": self.diastolic_mmhg,
            "pulse_bpm": self.pulse_bpm,
            "spo2_pct": self.spo2_pct,
        }
        expected = {
            "glucometer": {"blood_glucose_mg_dl", "fasting_or_postprandial"},
            "bp_monitor": {"systolic_mmhg", "diastolic_mmhg", "pulse_bpm"},
            "pulse_oximeter": {"spo2_pct"},
        }[self.device_type]
        present = {key for key, value in supplied.items() if value is not None}
        if not (self.source == "synthetic_ocr" and not present) and present != expected:
            raise ValueError(f"{self.device_type} requires exactly these reading fields: {', '.join(sorted(expected))}.")
        if self.recorded_at is not None:
            if self.recorded_at.tzinfo is None or self.recorded_at.utcoffset() is None:
                raise ValueError("recorded_at must include a timezone.")
            if self.recorded_at > datetime.now(timezone.utc) + timedelta(minutes=5):
                raise ValueError("recorded_at cannot be in the future.")
        return self

    def reading_values(self) -> dict[str, int | float | str]:
        fields = (
            "blood_glucose_mg_dl",
            "fasting_or_postprandial",
            "systolic_mmhg",
            "diastolic_mmhg",
            "pulse_bpm",
            "spo2_pct",
        )
        return {
            field: getattr(self, field)
            for field in fields
            if getattr(self, field) is not None
        }


def emergency_thresholds(values: dict[str, object]) -> list[str]:
    alerts: list[str] = []
    if int(values.get("systolic_mmhg") or 0) >= 180:
        alerts.append("systolic_mmhg")
    if int(values.get("diastolic_mmhg") or 0) >= 120:
        alerts.append("diastolic_mmhg")
    spo2 = values.get("spo2_pct")
    if isinstance(spo2, (int, float)) and spo2 < 90:
        alerts.append("spo2_pct")
    glucose = values.get("blood_glucose_mg_dl")
    if isinstance(glucose, (int, float)) and glucose < 55:
        alerts.append("blood_glucose_mg_dl")
    return alerts


def synthetic_device_reading(device_type: str) -> dict[str, int | float | str]:
    fixtures: dict[str, dict[str, int | float | str]] = {
        "glucometer": {
            "blood_glucose_mg_dl": 96.0,
            "fasting_or_postprandial": "fasting",
        },
        "bp_monitor": {
            "systolic_mmhg": 118,
            "diastolic_mmhg": 76,
            "pulse_bpm": 72,
        },
        "pulse_oximeter": {"spo2_pct": 98.0},
    }
    return fixtures[device_type].copy()


def decode_vital_values(readings_enc: object) -> dict[str, int | float | str]:
    if not isinstance(readings_enc, str):
        raise HTTPException(status_code=500, detail="A stored vital record has an invalid encoding.")
    try:
        values = json.loads(field_encryptor.decrypt_field(readings_enc) or "")
    except (
        TypeError,
        ValueError,
        json.JSONDecodeError,
        binascii.Error,
        InvalidToken,
        RuntimeError,
        GoogleAPICallError,
    ) as error:
        raise HTTPException(
            status_code=500,
            detail="A stored vital record could not be decrypted safely.",
        ) from error
    if not isinstance(values, dict) or not all(
        isinstance(key, str)
        and isinstance(value, (str, int, float))
        and not isinstance(value, bool)
        for key, value in values.items()
    ):
        raise HTTPException(status_code=500, detail="A stored vital record has an invalid shape.")
    return values


@router.post("/log-device-reading", status_code=201)
def log_device_reading(
    body: DeviceReadingInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("home_vitals")
    mode = os.environ.get("DEVICE_OCR_MODE", "synthetic_vitals").strip().casefold()
    if body.source == "synthetic_ocr":
        if mode != "synthetic_vitals":
            raise HTTPException(status_code=503, detail="Synthetic device OCR is disabled.")
        require_synthetic_test_identity(user)

    recorded_at = body.recorded_at or datetime.now(timezone.utc)
    values = body.reading_values()
    if body.source == "synthetic_ocr" and not values:
        values = synthetic_device_reading(body.device_type)
    alerts = emergency_thresholds(values)
    record_id = uuid.uuid4()
    db.execute(
        text(
            """
            INSERT INTO patient_vitals_logs (
                id, subject_uid, device_type, readings_enc, source, recorded_at
            )
            VALUES (
                :id, current_setting('app.user_id', true), :device_type,
                :readings_enc, :source, :recorded_at
            )
            """
        ),
        {
            "id": record_id,
            "device_type": body.device_type,
            "readings_enc": field_encryptor.encrypt_field(
                json.dumps(values, ensure_ascii=False, sort_keys=True)
            ),
            "source": body.source,
            "recorded_at": recorded_at,
        },
    )
    db.commit()
    return {
        "id": str(record_id),
        "device_type": body.device_type,
        "source": body.source,
        "mode": mode if body.source == "synthetic_ocr" else "manual_entry",
        "synthetic": body.source == "synthetic_ocr",
        "recorded_at": recorded_at.isoformat(),
        "readings": values,
        "emergency_warning": bool(alerts),
        "emergency_thresholds_crossed": alerts,
        "emergency_message": (
            "A critical threshold was entered. If this is happening now, call 112 or 108 "
            "or seek urgent professional help. This app is not an emergency monitoring service."
            if alerts
            else None
        ),
        "disclaimer": "Readings are user-entered or synthetic OCR fixtures and are not a diagnosis.",
    }


@router.get("/vitals-history")
def get_vitals_history(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    del user
    require_feature("home_vitals")
    records = db.execute(
        text(
            """
            SELECT id, device_type, readings_enc, source, recorded_at
            FROM patient_vitals_logs
            WHERE subject_uid = current_setting('app.user_id', true)
            ORDER BY recorded_at DESC, created_at DESC
            LIMIT 100
            """
        )
    ).mappings().all()
    return {
        "items": [
            {
                "id": str(row["id"]),
                "device_type": row["device_type"],
                "source": row["source"],
                "recorded_at": row["recorded_at"].isoformat(),
                "readings": decode_vital_values(row["readings_enc"]),
            }
            for row in records
        ],
        "disclaimer": "Stored readings are not diagnostic and do not replace device instructions or medical care.",
    }
