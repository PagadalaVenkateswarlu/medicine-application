from __future__ import annotations

import re
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_customer_db
from app.feature_flags import require_feature

router = APIRouter(prefix="/api/health", tags=["dose schedule preview"])

_WINDOWS = (
    ("empty_stomach", "Empty Stomach", "6:30 AM"),
    ("post_breakfast", "Post-Breakfast", "9:00 AM"),
    ("post_lunch", "Post-Lunch", "1:30 PM"),
    ("post_dinner", "Post-Dinner", "8:30 PM"),
    ("bedtime", "Bedtime", "10:00 PM"),
)


class DoseScheduleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


def _medicine_group(name: str) -> str:
    normalized = re.sub(r"\s+", " ", name).casefold()
    if "levothyroxine" in normalized or "thyroxine" in normalized:
        return "levothyroxine"
    if "calcium" in normalized:
        return "calcium"
    if "iron" in normalized or "ferrous" in normalized:
        return "iron"
    if any(term in normalized for term in ("metronidazole", "insulin", "sulfonylurea", "glimepiride", "glipizide")):
        return "manual_review"
    return "manual_review"


def build_candidate_schedule(medicines: list[dict[str, Any]]) -> dict[str, object]:
    slots: dict[str, list[dict[str, object]]] = {key: [] for key, _, _ in _WINDOWS}
    manual_review: list[dict[str, object]] = []
    safety_notes: list[str] = []
    groups = [
        _medicine_group(str(item.get("medicine_name") or ""))
        for item in medicines
    ]
    has_levothyroxine = "levothyroxine" in groups
    has_calcium = "calcium" in groups
    has_iron = "iron" in groups

    for medicine, group in zip(medicines, groups):
        name = str(medicine.get("medicine_name") or "").strip()
        if not name:
            continue
        entry = {
            "cabinet_item_id": medicine.get("id"),
            "medicine_name": name,
            "strength": medicine.get("strength"),
        }
        if group == "manual_review":
            manual_review.append(
                {
                    **entry,
                    "reason": "Cabinet data does not include prescribed dose, frequency, or meal instructions.",
                }
            )
            if "metronidazole" in name.casefold():
                safety_notes.append(
                    "Metronidazole: avoid alcohol as directed by the label or prescriber; ask a pharmacist if unsure."
                )
            if any(
                term in name.casefold()
                for term in ("insulin", "sulfonylurea", "glimepiride", "glipizide")
            ):
                safety_notes.append(
                    f"{name}: meal timing depends on the prescribed regimen; do not move a dose based on this preview."
                )
            continue

        if group == "levothyroxine":
            bucket = "empty_stomach"
        elif group == "calcium":
            if has_levothyroxine and has_iron:
                bucket = "bedtime"
            elif has_levothyroxine:
                bucket = "post_lunch"
            else:
                bucket = "post_breakfast"
        else:
            bucket = "post_lunch"
        slots[bucket].append(entry)

    if has_levothyroxine:
        safety_notes.append(
            "Levothyroxine candidate window: keep coffee, tea, and milk at least 60 minutes away; confirm the product label and timing with a clinician."
        )
    if has_calcium and has_iron:
        safety_notes.append(
            (
                "Calcium and iron candidate windows are 8.5 hours apart when levothyroxine is present, "
                "and 4.5 hours apart otherwise; confirm supplement timing with a pharmacist."
            )
        )
    if has_levothyroxine and (has_calcium or has_iron):
        safety_notes.append(
            "Levothyroxine and calcium/iron candidate windows are at least 7 hours apart in this preview; confirm the product label and timing with a clinician."
        )

    return {
        "mode": "deterministic_rule_preview",
        "schedule": [
            {
                "key": key,
                "meal_window": label,
                "time": clock_time,
                "medicines": slots[key],
            }
            for key, label, clock_time in _WINDOWS
        ],
        "requires_pharmacist_confirmation": manual_review,
        "spacing_and_lifestyle_notes": safety_notes,
        "dose_or_frequency_changed": False,
        "disclaimer": (
            "Candidate timing only. Cabinet data does not contain a verified prescription schedule. "
            "Confirm any timing change with your doctor or pharmacist; do not change a dose or frequency."
        ),
    }


@router.post("/optimize-dose-schedule")
def optimize_dose_schedule(
    body: DoseScheduleInput,
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    del body
    require_feature("dose_scheduler")
    require_feature("medicine_cabinet")
    consent = db.execute(
        text(
            """
            SELECT consented
            FROM customer_consents
            WHERE subject_uid = current_setting('app.user_id', true)
              AND purpose = 'medicine_cabinet'
            """
        )
    ).scalar_one_or_none()
    if consent is not True:
        raise HTTPException(
            status_code=403,
            detail="Active medicine-cabinet consent is required for a schedule preview.",
        )
    medicines = db.execute(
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
    result = build_candidate_schedule([dict(row) for row in medicines])
    return result
