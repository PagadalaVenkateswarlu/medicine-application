from __future__ import annotations

import binascii
import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from cryptography.fernet import InvalidToken
from google.api_core.exceptions import GoogleAPICallError
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import (
    feature_enabled,
    require_feature,
    require_synthetic_test_identity,
    synthetic_test_environment,
)
from app.api.home_vitals import decode_vital_values

router = APIRouter(prefix="/api/health", tags=["health timeline"])
_BIOMARKER_KEYS = ("egfr", "hba1c", "creatinine", "sgpt_alt", "potassium")


def _numeric_biomarkers(encoded_values: object) -> dict[str, float]:
    if not isinstance(encoded_values, str):
        raise HTTPException(status_code=500, detail="A stored health record has an invalid encoding.")
    try:
        raw_values = field_encryptor.decrypt_field(encoded_values) or ""
        values = json.loads(raw_values)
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
            detail="A stored health record could not be decrypted safely.",
        ) from error
    if not isinstance(values, dict):
        raise HTTPException(status_code=500, detail="A stored health record has an invalid shape.")

    result: dict[str, float] = {}
    for key in _BIOMARKER_KEYS:
        entry = values.get(key)
        if entry is None:
            continue
        raw_value = entry.get("value") if isinstance(entry, dict) else entry
        if isinstance(raw_value, bool):
            raise HTTPException(status_code=500, detail="A stored health value is invalid.")
        try:
            numeric_value = float(raw_value)
        except (TypeError, ValueError) as error:
            raise HTTPException(status_code=500, detail="A stored health value is invalid.") from error
        if not 0 <= numeric_value <= 100_000:
            raise HTTPException(status_code=500, detail="A stored health value is outside supported bounds.")
        result[key] = numeric_value
    return result


def _synthetic_trend_fixture(now: datetime) -> list[dict[str, object]]:
    return [
        {
            "recorded_at": (now - timedelta(days=60)).isoformat(),
            "source": "synthetic_trend_fixture",
            "biomarkers": {"egfr": 88.0, "hba1c": 5.7},
        },
        {
            "recorded_at": (now - timedelta(days=30)).isoformat(),
            "source": "synthetic_trend_fixture",
            "biomarkers": {"egfr": 86.0, "hba1c": 5.8},
        },
    ]


def _synthetic_trend_fixture_for_test_user(
    now: datetime,
    timeline_count: int,
    user: AuthenticatedUser,
) -> list[dict[str, object]]:
    if timeline_count >= 2 or not synthetic_test_environment():
        return []
    require_synthetic_test_identity(user)
    return _synthetic_trend_fixture(now)


def _recorded_taken_pct(taken: int, total: int) -> float | None:
    return round((taken / total) * 100, 1) if total else None


@router.get("/longitudinal-summary")
def get_longitudinal_summary(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("health_records")
    records = db.execute(
        text(
            """
            SELECT values_enc, source, created_at
            FROM patient_biomarkers
            WHERE subject_uid = current_setting('app.user_id', true)
            ORDER BY created_at DESC
            LIMIT 100
            """
        )
    ).mappings().all()
    timeline = [
        {
            "recorded_at": row["created_at"].isoformat(),
            "source": row["source"],
            "biomarkers": _numeric_biomarkers(row["values_enc"]),
        }
        for row in records
    ]

    adherence: dict[str, dict[str, object]] = {
        "7d": {"taken_logs": 0, "logged_total": 0, "recorded_taken_pct": None},
        "30d": {"taken_logs": 0, "logged_total": 0, "recorded_taken_pct": None},
    }
    if user.phone_number:
        phone_number = user.phone_number.strip()
        phone_hash = hashlib.sha256(phone_number.encode("utf-8")).hexdigest()
        legacy_phone_hash = hashlib.sha256(
            phone_number.lstrip("+").encode("utf-8")
        ).hexdigest()
        db.execute(
            text(
                """
                SELECT set_config('app.adherence_phone_hash', :phone_hash, true),
                       set_config('app.adherence_legacy_hash', :legacy_phone_hash, true)
                """
            ),
            {
                "phone_hash": phone_hash,
                "legacy_phone_hash": legacy_phone_hash,
            },
        )
        rows = db.execute(
            text(
                """
                SELECT
                    COUNT(*) FILTER (WHERE logged_at >= NOW() - INTERVAL '7 days') AS scheduled_7d,
                    COUNT(*) FILTER (WHERE logged_at >= NOW() - INTERVAL '7 days' AND status = 'TAKEN') AS taken_7d,
                    COUNT(*) FILTER (WHERE logged_at >= NOW() - INTERVAL '30 days') AS scheduled_30d,
                    COUNT(*) FILTER (WHERE logged_at >= NOW() - INTERVAL '30 days' AND status = 'TAKEN') AS taken_30d
                FROM adherence_logs
                WHERE phone_hash IN (
                    current_setting('app.adherence_phone_hash', true),
                    current_setting('app.adherence_legacy_hash', true)
                )
                  AND logged_at >= NOW() - INTERVAL '30 days'
                """
            )
        ).mappings().one()
        for label, taken_key, scheduled_key in (
            ("7d", "taken_7d", "scheduled_7d"),
            ("30d", "taken_30d", "scheduled_30d"),
        ):
            taken = int(rows[taken_key] or 0)
            scheduled = int(rows[scheduled_key] or 0)
            adherence[label] = {
                "taken_logs": taken,
                "logged_total": scheduled,
                "recorded_taken_pct": _recorded_taken_pct(taken, scheduled),
            }

    cabinet_items = db.execute(
        text(
            """
            SELECT id, medicine_name, strength
            FROM medicine_cabinet_items
            WHERE subject_uid = current_setting('app.user_id', true)
              AND expiry_date >= TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')
              AND safety_status NOT IN ('RECALLED_BATCH', 'EXPIRED', 'QUARANTINED')
            ORDER BY medicine_name
            LIMIT 100
            """
        )
    ).mappings().all()

    recent_vitals: list[dict[str, object]] = []
    if feature_enabled("home_vitals"):
        vital_rows = db.execute(
            text(
                """
                SELECT id, device_type, readings_enc, source, recorded_at
                FROM patient_vitals_logs
                WHERE subject_uid = current_setting('app.user_id', true)
                ORDER BY recorded_at DESC
                LIMIT 50
                """
            )
        ).mappings().all()
        recent_vitals = [
            {
                "id": str(row["id"]),
                "device_type": row["device_type"],
                "source": row["source"],
                "recorded_at": row["recorded_at"].isoformat(),
                "readings": decode_vital_values(row["readings_enc"]),
            }
            for row in vital_rows
        ]
    latest_vitals_by_device: dict[str, dict[str, object]] = {}
    for reading in recent_vitals:
        latest_vitals_by_device.setdefault(str(reading["device_type"]), reading)

    now = datetime.now(timezone.utc)
    synthetic_fixture = _synthetic_trend_fixture_for_test_user(
        now,
        len(timeline),
        user,
    )
    return {
        "timeline": timeline,
        "synthetic_trend_fixture": synthetic_fixture,
        "synthetic_trend_fixture_included": bool(synthetic_fixture),
        "adherence": adherence,
        "active_cabinet_medicines": [
            {
                "id": item["id"],
                "medicine_name": item["medicine_name"],
                "strength": item["strength"],
            }
            for item in cabinet_items
        ],
        "vitals_summary": {
            "record_count": len(recent_vitals),
            "latest_by_device": latest_vitals_by_device,
        },
        "physician_preconsult_brief": [
            "Share the dates and source of each lab result; values here are transcribed, not clinically interpreted.",
            "Review any recorded biomarker trend with your clinician; this app does not generate a diagnosis or risk category.",
            "Discuss the 7-day and 30-day reminder-log counts if they are useful context.",
            "Bring an up-to-date list of medicines, including the exact name and strength shown on the label.",
            "Ask your clinician what follow-up, if any, is appropriate; this app does not recommend treatment or dose changes.",
        ],
        "disclaimer": (
            "Synthetic trend fixtures are examples only and are not your health history. This summary is not a diagnosis or medical advice."
            if synthetic_fixture
            else "Stored values are shown without clinical interpretation. Reminder-log percentages describe only recorded actions, not doses actually taken. This summary is not a diagnosis or medical advice."
        ),
    }
