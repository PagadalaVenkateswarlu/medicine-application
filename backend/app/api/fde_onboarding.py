from __future__ import annotations

import csv
import io
import json
from datetime import date
from difflib import SequenceMatcher
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.ai_safety import schedule_x_blocks_online_order
from app.auth import AuthenticatedUser, get_current_user
from app.database import get_db
from app.feature_flags import require_staging_synthetic_identity
from app.models import AuditEvent, Medicine, Store, WorkspaceCollection
from app.medicine_safety import normalize_expiry_date
from app.services.store_readiness import evaluate_store_readiness

router = APIRouter(prefix="/api/fde", tags=["pharmacy onboarding"])
MAX_CATALOG_TEXT_BYTES = 1_000_000
_COLUMN_ALIASES = {
    "brand": ("brand", "brand_name", "medicine", "medicine_name", "item_name", "product", "description", "name"),
    "salt": ("generic", "salt", "composition", "active_ingredient"),
    "strength": ("strength", "dose", "composition_strength"),
    "dosage_form": ("dosage_form", "form", "pack_type", "medicine_form"),
    "schedule": ("schedule", "schedule_class", "drug_schedule"),
    "expiry": ("expiry", "expiry_date", "exp_date", "batch_expiry"),
    "batch_number": ("batch", "batch_number", "batch_no"),
    "quantity": ("quantity", "qty", "stock", "closing_stock"),
}


class LicenseMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    license_number: str | None = Field(default=None, max_length=80)
    expires_on: date | None = None


class StoreComplianceMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    form20: LicenseMetadata | None = None
    form21: LicenseMetadata | None = None
    cold_chain_capable: bool | None = None


class CatalogNormalizeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    source_text: str = Field(min_length=1, max_length=MAX_CATALOG_TEXT_BYTES)
    format: Literal["auto", "csv", "json"] = "auto"
    store_id: str | None = Field(default=None, min_length=1, max_length=128)
    compliance_metadata: StoreComplianceMetadata | None = None
    confirm_metadata_storage: bool = False


def _authorize_store(
    db: Session,
    user: AuthenticatedUser,
    requested_store_id: str,
) -> Store:
    require_staging_synthetic_identity(user)
    if user.role == "platform_admin":
        if not user.mfa_verified:
            raise HTTPException(status_code=403, detail="Platform-admin MFA is required.")
        db.execute(
            text(
                "SELECT set_config('app.platform_admin', 'true', true), "
                "set_config('app.admin_store_id', :store_id, true), "
                "set_config('app.user_id', :user_id, true), "
                "set_config('app.actor_id', :actor_id, true)"
            ),
            {
                "store_id": requested_store_id,
                "user_id": user.uid,
                "actor_id": user.actor_uid or user.uid,
            },
        )
    elif user.role == "owner":
        if requested_store_id != user.uid:
            raise HTTPException(status_code=403, detail="Store owners can only access their own store.")
        db.execute(
            text(
                "SELECT set_config('app.user_id', :store_id, true), "
                "set_config('app.actor_id', :actor_id, true)"
            ),
            {
                "store_id": user.uid,
                "actor_id": user.actor_uid or user.uid,
            },
        )
    else:
        raise HTTPException(status_code=403, detail="A verified store owner or MFA platform admin is required.")
    store = db.get(Store, requested_store_id)
    if store is None:
        raise HTTPException(status_code=404, detail="Store profile was not found.")
    return store


def _normalize_header(value: object) -> str:
    return str(value or "").strip().casefold().replace(" ", "_").replace("-", "_")


def _raw_rows(source_text: str, file_format: str) -> list[dict[str, object]]:
    try:
        encoded_size = len(source_text.encode("utf-8"))
    except UnicodeEncodeError as error:
        raise HTTPException(status_code=422, detail="Catalog text contains invalid Unicode.") from error
    if encoded_size > MAX_CATALOG_TEXT_BYTES:
        raise HTTPException(status_code=413, detail="Catalog source exceeds the 1 MB limit.")

    selected_format = file_format
    if selected_format == "auto":
        selected_format = "json" if source_text.lstrip().startswith(("[", "{")) else "csv"
    if selected_format == "json":
        try:
            payload = json.loads(source_text)
        except json.JSONDecodeError as error:
            raise HTTPException(status_code=422, detail="Catalog JSON could not be parsed.") from error
        if isinstance(payload, dict):
            payload = payload.get("rows", payload.get("items"))
        if not isinstance(payload, list) or not all(isinstance(row, dict) for row in payload):
            raise HTTPException(status_code=422, detail="Catalog JSON must contain a list of object rows.")
        rows = payload
    else:
        try:
            rows = list(csv.DictReader(io.StringIO(source_text, newline="")))
        except csv.Error as error:
            raise HTTPException(status_code=422, detail="Catalog CSV could not be parsed.") from error
    if not rows or len(rows) > 5000:
        raise HTTPException(status_code=422, detail="Catalog must contain between 1 and 5000 rows.")
    return [
        {_normalize_header(key): value for key, value in row.items()}
        for row in rows
    ]


def _value(row: dict[str, object], canonical_key: str) -> str | None:
    for alias in _COLUMN_ALIASES[canonical_key]:
        value = row.get(alias)
        if value is not None and str(value).strip():
            return str(value).strip()[:200]
    return None


def _expiry_days(value: str | None, today: date) -> tuple[int | None, str | None]:
    if value is None:
        return None, "expiry_unverified"
    try:
        normalized = date.fromisoformat(normalize_expiry_date(value))
    except ValueError:
        return None, "expiry_invalid"
    days = (normalized - today).days
    return days, "near_expiry" if days < 180 else None


def normalize_catalog_rows(
    raw_rows: list[dict[str, object]],
    existing_medicines: list[Medicine],
    today: date,
) -> list[dict[str, object]]:
    normalized_rows: list[dict[str, object]] = []
    for row in raw_rows:
        brand = _value(row, "brand")
        salt = _value(row, "salt")
        strength = _value(row, "strength")
        dosage_form = _value(row, "dosage_form")
        schedule = _value(row, "schedule")
        expiry = _value(row, "expiry")
        batch_number = _value(row, "batch_number")
        quantity = _value(row, "quantity")
        days_to_expiry, expiry_warning = _expiry_days(expiry, today)
        quarantine_reasons = []
        if schedule_x_blocks_online_order(schedule):
            quarantine_reasons.append("schedule_x")
        elif not schedule or "narcotic" in schedule.casefold():
            quarantine_reasons.append("schedule_unverified")
        if expiry_warning:
            quarantine_reasons.append(expiry_warning)

        normalized_brand = (brand or "").casefold()
        best_match: tuple[float, Medicine] | None = None
        for medicine in existing_medicines:
            if strength and (medicine.strength or "").strip().casefold() != strength.casefold():
                continue
            similarity = max(
                SequenceMatcher(None, normalized_brand, (medicine.brand or "").casefold()).ratio(),
                SequenceMatcher(None, normalized_brand, medicine.name.casefold()).ratio(),
            )
            if best_match is None or similarity > best_match[0]:
                best_match = similarity, medicine
        suggestion = (
            {
                "existing_sku_id": best_match[1].id,
                "existing_name": best_match[1].name,
                "existing_generic": best_match[1].generic,
                "existing_strength": best_match[1].strength,
                "existing_dosage_form": best_match[1].dosage_form,
                "similarity": round(best_match[0], 3),
                "requires_human_confirmation": True,
            }
            if best_match is not None and best_match[0] >= 0.86
            else None
        )
        warnings = []
        if not salt:
            warnings.append("salt_missing")
        if not strength:
            warnings.append("strength_missing")
        if not dosage_form:
            warnings.append("dosage_form_missing")
        if not schedule or "narcotic" in schedule.casefold():
            warnings.append("schedule_unverified")
        normalized_rows.append(
            {
                "brand": brand,
                "salt": salt,
                "strength": strength,
                "dosage_form": dosage_form,
                "schedule": schedule,
                "expiry": expiry,
                "days_to_expiry": days_to_expiry,
                "batch_number": batch_number,
                "quantity": quantity,
                "quarantined": bool(quarantine_reasons),
                "quarantine_reasons": quarantine_reasons,
                "warnings": warnings,
                "match_suggestion": suggestion,
            }
        )
    return normalized_rows


def _audit_fde(
    db: Session,
    user: AuthenticatedUser,
    store_id: str,
    event_type: str,
    metadata: dict[str, object],
) -> None:
    is_owner = user.role == "owner"
    db.add(
        AuditEvent(
            owner_id=store_id if is_owner else None,
            subject_uid=None if is_owner else user.uid,
            actor_id=user.actor_uid or user.uid,
            event_type=event_type,
            collection="fde_onboarding",
            record_count=1,
            verification_method="identity_platform",
            metadata_json={"store_id": store_id, **metadata},
        )
    )
    db.commit()


def _save_compliance_metadata(
    db: Session,
    user: AuthenticatedUser,
    store_id: str,
    metadata: StoreComplianceMetadata,
) -> bool:
    if user.role != "owner" or store_id != user.uid:
        raise HTTPException(
            status_code=403,
            detail="Only the authenticated store owner can submit store compliance metadata.",
        )
    serialized_metadata = metadata.model_dump(mode="json", exclude_none=True)
    if not serialized_metadata:
        return False
    collection = db.get(WorkspaceCollection, (store_id, "store_compliance"))
    payload = [serialized_metadata]
    if collection is None:
        db.add(
            WorkspaceCollection(
                owner_id=store_id,
                collection="store_compliance",
                payload=payload,
            )
        )
    else:
        collection.payload = payload
    return True


@router.post("/normalize-catalog")
def normalize_catalog(
    body: CatalogNormalizeInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_db),
) -> dict[str, object]:
    store_id = body.store_id or user.uid
    _authorize_store(db, user, store_id)
    metadata_saved = False
    if body.compliance_metadata is not None:
        if not body.confirm_metadata_storage:
            raise HTTPException(
                status_code=422,
                detail="Confirm storage of self-reported compliance metadata before submitting it.",
            )
        metadata_saved = _save_compliance_metadata(
            db, user, store_id, body.compliance_metadata
        )
    raw_rows = _raw_rows(body.source_text, body.format)
    existing = db.scalars(
        select(Medicine).where(Medicine.owner_id == store_id).limit(1000)
    ).all()
    normalized = normalize_catalog_rows(raw_rows, existing, date.today())
    readiness = evaluate_store_readiness(db, store_id)
    _audit_fde(
        db,
        user,
        store_id,
        "fde.catalog_normalization_preview",
        {
            "row_count": len(normalized),
            "quarantined_count": sum(bool(item["quarantined"]) for item in normalized),
            "compliance_metadata_saved": metadata_saved,
        },
    )
    return {
        "store_id": store_id,
        "normalized_skus": normalized,
        "row_count": len(normalized),
        "quarantined_count": sum(bool(item["quarantined"]) for item in normalized),
        "inventory_changed": False,
        "compliance_metadata_saved": metadata_saved,
        "readiness": readiness,
        "disclaimer": "Fuzzy matches are suggestions only. Review every row; no inventory is imported or published.",
    }


@router.get("/store-readiness/{store_id}")
def get_store_readiness(
    store_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_db),
) -> dict[str, object]:
    _authorize_store(db, user, store_id)
    result = evaluate_store_readiness(db, store_id)
    _audit_fde(
        db,
        user,
        store_id,
        "fde.store_readiness_viewed",
        {"readiness_score": result["score"]},
    )
    return result
