from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import require_feature
from app.core.kms_crypto import field_encryptor


router = APIRouter(prefix="/api", tags=["clinical care"])


@router.get("/customer/accessibility-preferences")
def get_accessibility_preferences(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    del user
    row = db.execute(
        text(
            """
            SELECT high_contrast, text_scale, palette, updated_at
            FROM customer_accessibility_preferences
            WHERE subject_uid = current_setting('app.user_id', true)
            """
        )
    ).mappings().first()
    if row is None:
        return {
            "high_contrast": False,
            "text_scale": 100,
            "palette": "sage",
            "synced": False,
        }
    return {
        "high_contrast": bool(row["high_contrast"]),
        "text_scale": int(row["text_scale"]),
        "palette": row["palette"] or "sage",
        "updated_at": row["updated_at"].isoformat(),
        "synced": True,
    }


@router.put("/customer/accessibility-preferences")
def save_accessibility_preferences(
    body: AccessibilityPreferencesInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    del user
    db.execute(
        text(
            """
            INSERT INTO customer_accessibility_preferences (
                subject_uid, high_contrast, text_scale, palette, updated_at
            )
            VALUES (
                current_setting('app.user_id', true), :high_contrast,
                :text_scale, :palette, now()
            )
            ON CONFLICT (subject_uid)
            DO UPDATE SET
                high_contrast = EXCLUDED.high_contrast,
                text_scale = EXCLUDED.text_scale,
                palette = EXCLUDED.palette,
                updated_at = now()
            """
        ),
        {
            "high_contrast": body.high_contrast,
            "text_scale": body.text_scale,
            "palette": body.palette or "sage",
        },
    )
    db.commit()
    return {
        "high_contrast": body.high_contrast,
        "text_scale": body.text_scale,
        "palette": body.palette or "sage",
        "synced": True,
    }


class AdherenceCheckinInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cabinet_item_id: int | None = Field(default=None, gt=0)
    family_profile_id: int | None = Field(default=None, gt=0)
    scheduled_at: datetime
    status: Literal["taken", "skipped", "delayed"]
    skip_reason: Literal[
        "side_effect",
        "too_expensive",
        "out_of_stock",
        "felt_better",
        "forgot",
        "other",
    ] | None = None
    notes: str | None = Field(default=None, max_length=1000)


class PolypharmacyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    family_profile_id: int | None = Field(default=None, gt=0)


class CarePathwayInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    family_profile_id: int | None = Field(default=None, gt=0)
    pathway_type: Literal[
        "post_cardiac_stent",
        "post_surgery",
        "dengue_recovery",
        "gestational_diabetes",
        "chronic_hypertension",
    ]
    start_date: date
    end_date: date
    follow_up_date: date | None = None
    expected_daily_vitals: dict[str, object] = Field(default_factory=dict)
    expected_symptoms: list[dict[str, object]] = Field(default_factory=list)
    red_flag_thresholds: dict[str, object] = Field(default_factory=dict)


class PathwayCheckinInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    log_date: date
    vitals: dict[str, object] = Field(default_factory=dict)
    symptoms: list[dict[str, object]] = Field(default_factory=list)


ACCESSIBILITY_PALETTES = (
    "sage",
    "ocean",
    "berry",
    "amber",
    "indigo",
    "teal",
    "coral",
    "slate",
)


class AccessibilityPreferencesInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    high_contrast: bool
    text_scale: int = Field(ge=80, le=200)
    palette: Literal[
        "sage",
        "ocean",
        "berry",
        "amber",
        "indigo",
        "teal",
        "coral",
        "slate",
    ] | None = None


@router.post("/health/adherence-checkin")
def adherence_checkin(
    body: AdherenceCheckinInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("care_coordination")
    if body.status == "skipped" and body.skip_reason is None:
        raise HTTPException(status_code=422, detail="A skip reason is required.")

    action = "none"
    workflow = {"type": "none", "human_review_required": False}
    if body.skip_reason == "too_expensive":
        action = "jan_aushadhi_alternative"
        workflow = {
            "type": "jan_aushadhi_alternative",
            "next_step": "GET /api/catalog/generic-alternatives",
            "human_review_required": True,
        }
    elif body.skip_reason == "side_effect":
        action = "pvpi_draft_signal"
        workflow = {
            "type": "pvpi_draft_signal",
            "next_step": "PVPI draft signal and pharmacist/caregiver notification",
            "human_review_required": True,
        }
    elif body.skip_reason == "out_of_stock":
        action = "refill_prompt"
        workflow = {
            "type": "nearby_stock",
            "next_step": "POST /api/mcp/tools/call",
            "human_review_required": True,
        }

    encrypted_notes = (
        field_encryptor.encrypt_field(body.notes)
        if body.notes
        else None
    )
    db.execute(
        text(
            """
            INSERT INTO adherence_checkin_events (
                user_id, family_profile_id, cabinet_item_id, scheduled_at,
                status, skip_reason, encrypted_notes, triggered_action
            )
            VALUES (
                current_setting('app.user_id', true), :family_profile_id,
                :cabinet_item_id, :scheduled_at, :status, :skip_reason,
                :encrypted_notes, :triggered_action
            )
            """
        ),
        {
            "family_profile_id": body.family_profile_id,
            "cabinet_item_id": body.cabinet_item_id,
            "scheduled_at": body.scheduled_at,
            "status": body.status,
            "skip_reason": body.skip_reason,
            "encrypted_notes": encrypted_notes,
            "triggered_action": action,
        },
    )
    db.commit()
    return {
        "recorded": True,
        "status": body.status,
        "workflow": workflow,
        "notes_stored": False,
        "requires_human_verification": True,
        "confidence_score": 1.0,
        "disclaimer": "This records a self-reported check-in, not proof a dose was taken or missed.",
    }


@router.post("/safety/polypharmacy-audit")
def polypharmacy_audit(
    body: PolypharmacyInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("medicine_cabinet")
    rows = db.execute(
        text(
            """
            SELECT id, medicine_name, strength, normalized_salts
            FROM medicine_cabinet_items
            WHERE subject_uid = current_setting('app.user_id', true)
              AND (:family_profile_id IS NULL
                   OR family_profile_id = :family_profile_id)
              AND expiry_date >= TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD')
            ORDER BY medicine_name
            """
        ),
        {"family_profile_id": body.family_profile_id},
    ).mappings().all()

    medicines = [dict(row) for row in rows]
    salt_to_items: dict[str, list[dict[str, object]]] = {}
    for item in medicines:
        normalized = item.get("normalized_salts")
        if not isinstance(normalized, list):
            continue
        for salt_entry in normalized:
            if not isinstance(salt_entry, dict):
                continue
            salt_name = str(salt_entry.get("salt_name") or "").strip()
            if salt_name:
                salt_to_items.setdefault(salt_name.casefold(), []).append(item)

    duplicate_salts = [
        {
            "salt": salt,
            "items": [
                {
                    "id": item["id"],
                    "medicine_name": item["medicine_name"],
                    "strength": item["strength"],
                }
                for item in items
            ],
        }
        for salt, items in salt_to_items.items()
        if len(items) > 1
    ]
    elderly_risk_terms = (
        "diazepam",
        "alprazolam",
        "dicyclomine",
        "diphenhydramine",
        "amitriptyline",
    )
    risk_items = [
        {
            "id": item["id"],
            "medicine_name": item["medicine_name"],
            "reason": "Potentially inappropriate geriatric review combination",
        }
        for item in medicines
        if any(term in str(item["medicine_name"]).casefold() for term in elderly_risk_terms)
    ]
    review_required = len(medicines) >= 5 or bool(duplicate_salts) or bool(risk_items)
    return {
        "active_medicine_count": len(medicines),
        "polypharmacy_threshold_crossed": len(medicines) >= 5,
        "duplicate_salts": duplicate_salts,
        "geriatric_risk_items": risk_items,
        "downloadable_review_sheet": {
            "title": "Doctor & Pharmacist Medication Review Sheet",
            "items": medicines,
            "flags": duplicate_salts + risk_items,
        },
        "requires_human_verification": review_required,
        "confidence_score": 0.85 if medicines else 0.0,
        "disclaimer": (
            "Automated review aid only. It does not diagnose or recommend stopping, starting, "
            "or changing medicines. Consult a doctor and pharmacist."
        ),
    }


@router.get("/health/depletion-forecast")
def depletion_forecast(
    family_profile_id: int | None = None,
    user: Annotated[AuthenticatedUser, Depends(require_customer)] = None,
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("medicine_cabinet")
    rows = db.execute(
        text(
            """
            SELECT id, medicine_name, strength, initial_units_count,
                   daily_dosage_units, estimated_depletion_date
            FROM medicine_cabinet_items
            WHERE subject_uid = current_setting('app.user_id', true)
              AND (:family_profile_id IS NULL
                   OR family_profile_id = :family_profile_id)
            ORDER BY estimated_depletion_date NULLS LAST, medicine_name
            """
        ),
        {"family_profile_id": family_profile_id},
    ).mappings().all()
    today = date.today()
    forecasts: list[dict[str, object]] = []
    for row in rows:
        initial = row["initial_units_count"]
        daily = row["daily_dosage_units"]
        if initial is None or daily is None:
            continue
        try:
            daily_value = float(daily)
            if daily_value <= 0:
                continue
            days_remaining = max(0, int(Decimal(str(initial)) / Decimal(str(daily_value)).to_integral_value(rounding="ROUND_CEILING")))
            depletion = today + timedelta(days=days_remaining)
        except (TypeError, ValueError, ArithmeticError):
            continue
        forecasts.append(
            {
                "cabinet_item_id": row["id"],
                "medicine_name": row["medicine_name"],
                "strength": row["strength"],
                "days_remaining": days_remaining,
                "estimated_depletion_date": depletion.isoformat(),
                "refill_prompt": days_remaining <= 5,
                "split_order_prefill": days_remaining <= 5,
            }
        )
    return {
        "family_profile_id": family_profile_id,
        "items": forecasts,
        "requires_human_verification": True,
        "confidence_score": 0.9 if forecasts else 0.0,
        "disclaimer": "Estimates depend on the entered units and dosage. Confirm actual use with a pharmacist.",
    }


@router.post("/health/care-pathways", status_code=201)
def create_care_pathway(
    body: CarePathwayInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("care_coordination")
    if body.end_date < body.start_date:
        raise HTTPException(status_code=422, detail="The pathway end date cannot precede the start date.")
    row = db.execute(
        text(
            """
            INSERT INTO care_pathways (
                user_id, family_profile_id, pathway_type, start_date, end_date,
                follow_up_date, expected_daily_vitals, expected_symptoms,
                red_flag_thresholds
            )
            VALUES (
                current_setting('app.user_id', true), :family_profile_id,
                :pathway_type, :start_date, :end_date, :follow_up_date,
                CAST(:expected_daily_vitals AS JSONB),
                CAST(:expected_symptoms AS JSONB),
                CAST(:red_flag_thresholds AS JSONB)
            )
            RETURNING id
            """
        ),
        {
            "family_profile_id": body.family_profile_id,
            "pathway_type": body.pathway_type,
            "start_date": body.start_date,
            "end_date": body.end_date,
            "follow_up_date": body.follow_up_date,
            "expected_daily_vitals": __import__("json").dumps(body.expected_daily_vitals),
            "expected_symptoms": __import__("json").dumps(body.expected_symptoms),
            "red_flag_thresholds": __import__("json").dumps(body.red_flag_thresholds),
        },
    ).one()
    db.commit()
    return {
        "pathway_id": row.id,
        "requires_human_verification": True,
        "confidence_score": 0.9,
        "disclaimer": "This is a structured recovery check-in template, not a diagnosis or treatment plan.",
    }


@router.get("/health/care-pathways")
def list_care_pathways(
    family_profile_id: int | None = None,
    user: Annotated[AuthenticatedUser, Depends(require_customer)] = None,
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("care_coordination")
    rows = db.execute(
        text(
            """
            SELECT id, family_profile_id, pathway_type, start_date, end_date,
                   follow_up_date, expected_daily_vitals, expected_symptoms,
                   red_flag_thresholds, created_at
            FROM care_pathways
            WHERE user_id = current_setting('app.user_id', true)
              AND (:family_profile_id IS NULL
                   OR family_profile_id = :family_profile_id)
            ORDER BY start_date DESC
            """
        ),
        {"family_profile_id": family_profile_id},
    ).mappings().all()
    return {
        "items": [dict(row) for row in rows],
        "requires_human_verification": True,
        "confidence_score": 1.0,
    }


@router.post("/health/care-pathways/{pathway_id}/checkin")
def checkin_care_pathway(
    pathway_id: int,
    body: PathwayCheckinInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("care_coordination")
    pathway = db.execute(
        text(
            """
            SELECT id, red_flag_thresholds
            FROM care_pathways
            WHERE id = :pathway_id
              AND user_id = current_setting('app.user_id', true)
            """
        ),
        {"pathway_id": pathway_id},
    ).mappings().first()
    if pathway is None:
        raise HTTPException(status_code=404, detail="Care pathway not found.")

    thresholds = pathway["red_flag_thresholds"] or {}
    anomaly_score = 0.0
    for key, value in body.vitals.items():
        threshold = thresholds.get(key)
        if isinstance(threshold, (int, float)) and isinstance(value, (int, float)):
            if abs(float(value) - float(threshold)) / max(abs(float(threshold)), 1.0) > 0.25:
                anomaly_score += 25.0
    anomaly_score = min(100.0, anomaly_score + 10.0 * len(body.symptoms))
    escalated = anomaly_score >= 50.0
    db.execute(
        text(
            """
            INSERT INTO pathway_daily_logs (
                user_id, pathway_id, log_date, vitals, symptoms,
                anomaly_score, escalated
            )
            VALUES (
                current_setting('app.user_id', true), :pathway_id, :log_date,
                CAST(:vitals AS JSONB), CAST(:symptoms AS JSONB),
                :anomaly_score, :escalated
            )
            ON CONFLICT (pathway_id, log_date)
            DO UPDATE SET vitals = EXCLUDED.vitals,
                          symptoms = EXCLUDED.symptoms,
                          anomaly_score = EXCLUDED.anomaly_score,
                          escalated = EXCLUDED.escalated
            """
        ),
        {
            "pathway_id": pathway_id,
            "log_date": body.log_date,
            "vitals": __import__("json").dumps(body.vitals),
            "symptoms": __import__("json").dumps(body.symptoms),
            "anomaly_score": Decimal(str(anomaly_score)),
            "escalated": escalated,
        },
    )
    db.commit()
    return {
        "anomaly_score": anomaly_score,
        "escalated": escalated,
        "action": (
            "Seek immediate clinical/caregiver help if red flags are present."
            if escalated
            else "Continue routine monitoring and share trends with the care team."
        ),
        "requires_human_verification": True,
        "confidence_score": 0.7,
        "disclaimer": "This score is not a diagnosis and cannot replace clinician review.",
    }
