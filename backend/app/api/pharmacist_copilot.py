from __future__ import annotations

import os
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, get_current_user
from app.database import get_tenant_db
from app.feature_flags import require_feature
from app.jobs.cdsco_sync import find_store_batch_recall_matches

router = APIRouter(prefix="/api/pharmacist", tags=["pharmacist safety"])


class PrescriptionItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    strength: str | None = Field(default=None, max_length=80)
    salt: str | None = Field(default=None, max_length=120)
    ambiguous: bool = False
    dosage_form: str | None = Field(default=None, max_length=80)


class PharmacistCopilotInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[PrescriptionItemInput] = Field(min_length=1, max_length=20)


def _is_store_verified(user: AuthenticatedUser) -> bool:
    verified_store_ids = {
        value.strip()
        for value in os.environ.get("VERIFIED_PUBLIC_STORE_IDS", "").split(",")
        if value.strip() and not value.strip().startswith(("__REQUIRED_", "YOUR_"))
    }
    if user.uid not in verified_store_ids:
        return False
    return user.role == "owner" or (
        user.role == "staff"
        and user.pharmacist_verified
        and bool(user.pharmacist_registration)
    )


def build_lasa_warnings(
    medicine_names: list[str],
    pairs: list[dict[str, object]],
) -> list[dict[str, object]]:
    normalized_items = [name.casefold().strip() for name in medicine_names]
    warnings: list[dict[str, str]] = []
    for pair in pairs:
        brand_a = str(pair["brand_a"]).casefold().strip()
        brand_b = str(pair["brand_b"]).casefold().strip()
        if not any(
            item == brand_a or item == brand_b
            or brand_a in item or brand_b in item
            for item in normalized_items
        ):
            continue
        warnings.append(
            {
                "brand_pair": f"{pair['brand_a']} / {pair['brand_b']}",
                "instruction": str(pair["check_instruction"]),
                "requires_double_check": True,
            }
        )
    return warnings


def build_nti_substitution_flags(items: list[PrescriptionItemInput]) -> list[dict[str, object]]:
    nti_terms = {
        "levothyroxine",
        "warfarin",
        "phenytoin",
        "carbamazepine",
        "valproate",
        "tacrolimus",
        "cyclosporine",
    }
    return [
        {
            "medicine_name": item.name,
            "salt": item.salt,
            "block_substitution": True,
            "requires_explicit_prescriber_approval": True,
            "reason": "Narrow therapeutic index medicine substitution requires explicit prescriber approval.",
        }
        for item in items
        if any(term in (item.name + " " + (item.salt or "")).casefold() for term in nti_terms)
    ]


@router.post("/copilot-assist")
def pharmacist_copilot_assist(
    payload: PharmacistCopilotInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("pharmacist_copilot")
    if user.role not in {"owner", "staff"}:
        raise HTTPException(status_code=403, detail="Store pharmacist access is required.")
    development = os.environ.get("APP_ENV", "production").strip().casefold() == "development"
    if user.role == "staff":
        if not user.pharmacist_verified or not user.pharmacist_registration:
            raise HTTPException(status_code=403, detail="A verified pharmacist claim is required.")
    if not _is_store_verified(user) and not development:
        raise HTTPException(status_code=403, detail="A verified pharmacy and pharmacist are required.")

    pairs = db.execute(
        text(
            """
            SELECT brand_a, brand_b, check_instruction
            FROM lasa_drug_pairs
            WHERE active IS TRUE
            ORDER BY id
            """
        )
    ).mappings().all()
    warnings = build_lasa_warnings(
        [item.name for item in payload.items],
        [dict(pair) for pair in pairs],
    )

    exact_inventory_matches: list[dict[str, object]] = []
    for item in payload.items:
        dosage_form = item.dosage_form
        rows = db.execute(
            text(
                """
                SELECT id, name, generic, strength, dosage_form,
                       batch_number, batch_expiry_date,
                       stock, reserved_qty, public_listed
                FROM medicines
                WHERE owner_id = current_setting('app.user_id', true)
                  AND LOWER(TRIM(COALESCE(generic, ''))) =
                      LOWER(TRIM(COALESCE(:salt, '')))
                  AND (:strength IS NULL
                       OR LOWER(TRIM(COALESCE(strength, ''))) =
                          LOWER(TRIM(:strength)))
                  AND (:dosage_form IS NULL
                       OR LOWER(TRIM(COALESCE(dosage_form, ''))) =
                          LOWER(TRIM(:dosage_form)))
                  AND stock - reserved_qty > 0
                ORDER BY batch_expiry_date DESC NULLS LAST, name, id
                LIMIT 20
                """
            ),
            {
                "salt": item.salt,
                "strength": item.strength,
                "dosage_form": dosage_form,
            },
        ).mappings().all()
        exact_inventory_matches.extend(
            {
                "prescribed_name": item.name,
                "medicine_id": int(row["id"]),
                "medicine_name": row["name"],
                "salt": row["generic"],
                "strength": row["strength"],
                "dosage_form": row["dosage_form"],
                "batch_number": row["batch_number"],
                "batch_expiry_date": (
                    row["batch_expiry_date"].isoformat()
                    if row["batch_expiry_date"] is not None
                    else None
                ),
                "available_quantity": max(
                    0,
                    int(row["stock"]) - int(row["reserved_qty"]),
                ),
                "public_listed": bool(row["public_listed"]),
            }
            for row in rows
        )
    recall_matches = find_store_batch_recall_matches(db, user.uid)

    clarification = None
    if any(item.ambiguous for item in payload.items):
        clarification = {
            "subject": "Clarification requested on prescription",
            "message": (
                "Could you please confirm the intended medicine name, active ingredient, "
                "strength, dosage form, route, frequency, and duration for the unclear item(s)? "
                "Please confirm before the request is processed. No substitutions have been made."
            ),
        }
    nti_flags = build_nti_substitution_flags(payload.items)
    return {
        "mode": "deterministic_lasa_rules",
        "synthetic": development,
        "verified_operator": _is_store_verified(user),
        "lasa_warnings": warnings,
        "draft_doctor_clarification": clarification,
        "nti_substitution_flags": nti_flags,
        "substitution_allowed": not bool(nti_flags),
        "exact_inventory_matches": exact_inventory_matches,
        "recalled_store_batches": recall_matches,
        "batch_recall_block": bool(recall_matches),
        "requires_human_verification": True,
        "confidence_score": 0.95,
        "disclaimer": (
            "This is a non-diagnostic double-check aid. Confirm against the original prescription; "
            "it does not approve, prescribe, or substitute medicines."
        ),
    }
