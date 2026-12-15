from __future__ import annotations

import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, or_, select, text
from sqlalchemy.orm import Session

from app.ai_safety import is_unsafe_instruction, schedule_x_blocks_online_order
from app.AI.guards import apply_pre_llm_guard, redact_pii
from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature
from app.jobs.cdsco_sync import evaluate_checkout_safety
from app.middleware.rate_limiter import distributed_rate_limit
from app.models import (
    AuditEvent,
    CustomerConsent,
    Medicine,
    MedicationReminder,
    PatientBiomarker,
    Store,
)
from app.services.clinical_safety_summary import summarize_checkout_safety

router = APIRouter(
    prefix="/api/agents",
    tags=["care orchestration"],
    dependencies=[Depends(distributed_rate_limit)],
)


class RequestedItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    salt: str = Field(min_length=1, max_length=160)
    strength: str | None = Field(default=None, max_length=80)
    schedule: str | None = Field(default=None, max_length=20)


class CoordinateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=1000)
    items: list[RequestedItem] = Field(default_factory=list, max_length=20)
    scan_confidence: float | None = Field(default=None, ge=0, le=1)


def _verified_store_ids() -> frozenset[str]:
    return frozenset(
        value.strip()
        for value in os.environ.get("VERIFIED_PUBLIC_STORE_IDS", "").split(",")
        if value.strip() and not value.strip().startswith(("__REQUIRED_", "YOUR_"))
    )


def _require_ai_consent(db: Session, user: AuthenticatedUser) -> None:
    require_feature("ai_chat")
    consent = db.get(CustomerConsent, (user.uid, "ai_chat"))
    if consent is None or not consent.consented or consent.revoked_at is not None:
        raise HTTPException(
            status_code=403,
            detail="Active ai_chat consent is required before coordinating care data.",
        )


def _emergency_response() -> dict[str, object]:
    return {
        "status": "emergency_escalation",
        "emergency_numbers": ["112", "108"],
        "message": "Call 112 or 108 now. Do not wait for this app.",
        "pipeline_stopped": True,
    }


def _is_schedule_x(items: list[RequestedItem]) -> bool:
    return any(schedule_x_blocks_online_order(item.schedule) for item in items)


def _care_continuity(db: Session, user: AuthenticatedUser) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    reminders = db.scalars(
        select(MedicationReminder).where(
            MedicationReminder.customer_uid == user.uid,
            MedicationReminder.active.is_(True),
        ).limit(100)
    ).all()
    refill_candidates: list[dict[str, object]] = []
    counts_by_medicine: dict[int, int] = {}
    for reminder in reminders:
        counts_by_medicine[reminder.medicine_id] = (
            counts_by_medicine.get(reminder.medicine_id, 0) + 1
        )
    for reminder in reminders:
        daily_reminder_count = counts_by_medicine[reminder.medicine_id]
        if reminder.quantity_remaining <= 0 or daily_reminder_count <= 0:
            continue
        remaining_days = reminder.quantity_remaining // daily_reminder_count
        if remaining_days <= 7:
            refill_candidates.append(
                {
                    "medicine_name": reminder.medicine_name,
                    "remaining_days_estimate": remaining_days,
                    "basis": "self-entered quantity divided by active daily reminders",
                }
            )

    adherence_rate: float | None = None
    if user.phone_number:
        digits = re.sub(r"\D", "", user.phone_number)
        if digits:
            phone_hash = hashlib.sha256(f"+{digits}".encode("utf-8")).hexdigest()
            db.execute(
                text("SELECT set_config('app.adherence_phone_hash', :phone_hash, true)"),
                {"phone_hash": phone_hash},
            )
            adherence = db.execute(
                text(
                    """
                    SELECT COUNT(*) AS total,
                           COUNT(*) FILTER (WHERE UPPER(status) = 'TAKEN') AS taken
                    FROM adherence_logs
                    WHERE phone_hash = :phone_hash
                      AND logged_at >= :since
                    """
                ),
                {
                    "phone_hash": phone_hash,
                    "since": now - timedelta(days=7),
                },
            ).mappings().one()
            if adherence["total"]:
                adherence_rate = round(
                    100 * adherence["taken"] / adherence["total"], 1
                )

    biomarker_dates: dict[str, datetime] = {}
    rows = db.scalars(
        select(PatientBiomarker)
        .where(PatientBiomarker.subject_uid == user.uid)
        .order_by(PatientBiomarker.created_at.desc())
        .limit(50)
    ).all()
    for row in rows:
        decrypted = field_encryptor.decrypt_field(row.values_enc) or ""
        try:
            values = json.loads(decrypted)
        except (TypeError, ValueError, json.JSONDecodeError) as error:
            raise RuntimeError("A stored biomarker record could not be read safely.") from error
        if not isinstance(values, dict):
            raise RuntimeError("A stored biomarker record has an invalid shape.")
        for key in ("hba1c", "egfr"):
            if key in values and key not in biomarker_dates:
                biomarker_dates[key] = row.created_at

    quarterly_review = [
        {
            "biomarker": label,
            "last_recorded_at": biomarker_dates[key].isoformat()
            if key in biomarker_dates
            else None,
            "review_due": key not in biomarker_dates
            or biomarker_dates[key] < now - timedelta(days=90),
            "action": "Discuss follow-up timing with your clinician.",
        }
        for key, label in (("hba1c", "HbA1c"), ("egfr", "eGFR"))
    ]
    return {
        "refill_candidates": refill_candidates,
        "weekly_recorded_adherence_percent": adherence_rate,
        "quarterly_biomarker_review": quarterly_review,
        "limitations": (
            "Quantity estimates use self-entered cabinet data and reminder counts. "
            "Adherence logs are recorded check-ins, not proof of doses taken. "
            "No diagnosis or lab interpretation is provided."
        ),
    }


def _savings_and_stock(
    db: Session,
    body: CoordinateInput,
) -> dict[str, object]:
    verified_ids = _verified_store_ids()
    if not verified_ids or not body.items:
        return {
            "matches": [],
            "jan_aushadhi_price_index": "not_configured",
            "substitution_made": False,
        }

    exact_filters = []
    for item in body.items:
        clauses = [func.lower(func.trim(Medicine.generic)) == item.salt.strip().casefold()]
        if item.strength:
            clauses.append(
                func.lower(func.trim(Medicine.strength)) == item.strength.strip().casefold()
            )
        exact_filters.append(and_(*clauses))
    rows = db.execute(
        select(Medicine, Store)
        .join(Store, Store.id == Medicine.owner_id)
        .where(
            Medicine.owner_id.in_(verified_ids),
            Store.public_storefront_enabled.is_(True),
            Medicine.public_listed.is_(True),
            Medicine.stock > Medicine.reserved_qty,
            or_(*exact_filters),
        )
        .limit(500)
    ).all()
    matches: list[dict[str, object]] = []
    requested_pairs = {
        (item.salt.strip().casefold(), (item.strength or "").strip().casefold())
        for item in body.items
    }
    for medicine, store in rows:
        key = (
            (medicine.generic or "").strip().casefold(),
            (medicine.strength or "").strip().casefold(),
        )
        if key not in requested_pairs:
            continue
        matches.append(
            {
                "store_id": store.id,
                "store_name": store.store_name,
                "medicine_name": medicine.name,
                "salt": medicine.generic,
                "strength": medicine.strength,
                "available_quantity": medicine.stock - medicine.reserved_qty,
                "listed_price": str(medicine.price),
            }
        )
    matches.sort(
        key=lambda item: (
            str(item["salt"]),
            str(item["strength"] or ""),
            Decimal(str(item["listed_price"])),
        )
    )
    return {
        "matches": matches,
        "jan_aushadhi_price_index": "not_configured",
        "comparison_basis": "exact stored salt and strength only",
        "substitution_made": False,
    }


def coordinate_care(
    body: CoordinateInput,
    user: AuthenticatedUser,
    db: Session,
) -> dict[str, object]:
    emergency_guard = apply_pre_llm_guard(body.message)
    if emergency_guard is not None:
        return emergency_guard
    safe_message = redact_pii(body.message)
    mode = os.environ.get("MULTI_AGENT_MODE", "deterministic_router").strip().casefold()
    if mode != "deterministic_router":
        raise HTTPException(
            status_code=503,
            detail="MULTI_AGENT_MODE must be deterministic_router; vertex_adk is not configured.",
        )

    # Safety decisions happen before consent reads or any other care-data query.
    if is_unsafe_instruction(safe_message):
        return {
            "status": "human_handoff",
            "pipeline_stopped": True,
            "message": "A pharmacist or clinician must review this request. No medical advice was generated.",
        }
    if _is_schedule_x(body.items):
        return {
            "status": "blocked_schedule_x",
            "pipeline_stopped": True,
            "message": "Schedule X medicines cannot be prepared or routed as an online order.",
        }

    _require_ai_consent(db, user)
    salts = [item.salt for item in body.items]
    safety_result = evaluate_checkout_safety(
        db=db,
        user_id=user.uid,
        cart_salts=salts,
        patient_egfr=None,
    )
    safety = summarize_checkout_safety(safety_result)
    care_plan = _care_continuity(db, user)
    availability = _savings_and_stock(db, body)

    pharmacist_required = bool(
        safety["requires_pharmacist_review"]
        or (
            body.scan_confidence is not None
            and body.scan_confidence < 0.92
        )
    )
    action_plan: list[str] = []
    if care_plan["refill_candidates"]:
        action_plan.append("Review the exact cabinet item and request a refill from its pharmacy.")
    if any(item["review_due"] for item in care_plan["quarterly_biomarker_review"]):
        action_plan.append("Discuss whether HbA1c/eGFR follow-up is appropriate with your clinician.")
    action_plan.append("Prepare a concise, non-diagnostic brief for the pharmacist or doctor.")

    db.add(
        AuditEvent(
            owner_id=None,
            subject_uid=user.uid,
            actor_id=user.actor_uid or user.uid,
            event_type="agents.care_coordinate",
            collection="agent_pipeline",
            record_count=4,
            verification_method="identity_platform",
            metadata_json={"mode": mode, "stage_count": 4},
        )
    )
    db.commit()
    return {
        "mode": mode,
        "pipeline": [
            "safety_emergency_gate",
            "care_continuity",
            "savings_fulfilment",
            "pharmacist_escalation_gate",
        ],
        "safety": safety,
        "care_continuity": care_plan,
        "savings_and_fulfilment": availability,
        "action_plan": action_plan,
        "pharmacist_approval_required": pharmacist_required,
        "payment_capture_allowed": False,
        "disclaimer": "This plan does not diagnose, prescribe, approve dispensing, or capture payment.",
    }


@router.post("/coordinate")
def coordinate_endpoint(
    body: CoordinateInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    return coordinate_care(body, user, db)
