from __future__ import annotations

import math
import os
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, get_current_user
from app.database import get_db
from app.feature_flags import require_feature, require_staging_synthetic_identity
from app.jobs.cdsco_sync import evaluate_checkout_safety
from app.middleware.rate_limiter import distributed_rate_limit
from app.models import AuditEvent, CustomerConsent, Medicine, Store
from app.ai_safety import schedule_x_blocks_online_order
from app.services.clinical_safety_summary import summarize_checkout_safety
from app.services.store_readiness import evaluate_store_readiness

router = APIRouter(
    prefix="/api/mcp/tools",
    tags=["MCP tools"],
    dependencies=[Depends(distributed_rate_limit)],
)

CONSENT_PURPOSE = "ai_chat"
ABSTAIN_CLINIC_SOURCE = (
    "A trusted, verified clinician prescription source is not configured; "
    "no refill cart was prepared."
)


class StockInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    salt: str = Field(min_length=1, max_length=160)
    strength: str = Field(min_length=1, max_length=80)


class ClinicalSafetyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    salts: list[str] = Field(min_length=1, max_length=20)


class ClinicCartItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=160)
    strength: str = Field(min_length=1, max_length=80)
    schedule: str | None = Field(default=None, max_length=20)


class ClinicCartInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    clinic_id: str = Field(min_length=1, max_length=128)
    prescription_reference: str = Field(min_length=1, max_length=128)
    items: list[ClinicCartItem] = Field(min_length=1, max_length=20)


class StoreReadinessInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ToolCallInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool_name: Literal[
        "mcp_check_local_stock",
        "mcp_evaluate_clinical_safety",
        "mcp_prepare_clinic_cart",
        "mcp_audit_store_readiness",
    ]
    arguments: dict[str, object] = Field(default_factory=dict)


_ARGUMENT_MODELS: dict[str, type[BaseModel]] = {
    "mcp_check_local_stock": StockInput,
    "mcp_evaluate_clinical_safety": ClinicalSafetyInput,
    "mcp_prepare_clinic_cart": ClinicCartInput,
    "mcp_audit_store_readiness": StoreReadinessInput,
}


def _verified_public_store_ids() -> frozenset[str]:
    return frozenset(
        value.strip()
        for value in os.environ.get("VERIFIED_PUBLIC_STORE_IDS", "").split(",")
        if value.strip() and not value.strip().startswith(("__REQUIRED_", "YOUR_"))
    )


def _set_identity_context(db: Session, user: AuthenticatedUser) -> None:
    require_staging_synthetic_identity(user)
    db.execute(
        text(
            "SELECT set_config('app.user_id', :user_id, true), "
            "set_config('app.actor_id', :actor_id, true)"
        ),
        {
            "user_id": user.uid,
            "actor_id": user.actor_uid or user.uid,
        },
    )


def _audit_tool_call(
    db: Session,
    user: AuthenticatedUser,
    tool_name: str,
    argument_keys: list[str],
) -> None:
    db.add(
        AuditEvent(
            owner_id=user.uid if user.role in {"owner", "staff"} else None,
            subject_uid=(
                user.uid
                if user.role not in {"owner", "staff"}
                else None
            ),
            actor_id=user.actor_uid or user.uid,
            event_type=f"mcp.{tool_name}",
            collection="mcp_tools",
            record_count=1,
            verification_method="identity_platform",
            metadata_json={"argument_keys": argument_keys},
        )
    )
    db.commit()


def _require_patient_ai_consent(db: Session, user: AuthenticatedUser) -> None:
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="A verified customer account is required.")
    require_feature("ai_chat")
    consent = db.get(CustomerConsent, (user.uid, CONSENT_PURPOSE))
    if consent is None or not consent.consented or consent.revoked_at is not None:
        raise HTTPException(
            status_code=403,
            detail="Active ai_chat consent is required before using this MCP tool.",
        )


def _distance_km(lat_a: float, lon_a: float, lat_b: float, lon_b: float) -> float:
    lat1, lat2 = math.radians(lat_a), math.radians(lat_b)
    delta_lat = lat2 - lat1
    delta_lon = math.radians(lon_b - lon_a)
    value = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    )
    return 6371.0 * 2 * math.asin(math.sqrt(min(1.0, value)))


def check_local_stock(db: Session, payload: StockInput) -> dict[str, object]:
    verified_ids = _verified_public_store_ids()
    if not verified_ids:
        return {"items": [], "status": "no_verified_public_stores"}

    candidates = db.execute(
        select(Medicine, Store)
        .join(Store, Store.id == Medicine.owner_id)
        .where(
            Medicine.owner_id.in_(verified_ids),
            Medicine.public_listed.is_(True),
            Store.public_storefront_enabled.is_(True),
            Store.latitude.is_not(None),
            Store.longitude.is_not(None),
            func.lower(func.trim(Medicine.generic)) == payload.salt.strip().casefold(),
            func.lower(func.trim(Medicine.strength)) == payload.strength.strip().casefold(),
        )
        .limit(500)
    ).all()
    results: list[dict[str, object]] = []
    for medicine, store in candidates:
        if (
            (medicine.generic or "").strip().casefold() != payload.salt.strip().casefold()
            or (medicine.strength or "").strip().casefold()
            != payload.strength.strip().casefold()
        ):
            continue
        distance = _distance_km(
            payload.latitude,
            payload.longitude,
            store.latitude,
            store.longitude,
        )
        available = max(0, medicine.stock - medicine.reserved_qty)
        if distance <= 25 and available > 0:
            results.append(
                {
                    "store_id": store.id,
                    "store_name": store.store_name,
                    "medicine_name": medicine.name,
                    "salt": medicine.generic,
                    "strength": medicine.strength,
                    "available_quantity": available,
                    "distance_km": round(distance, 2),
                }
            )
    return {"items": sorted(results, key=lambda row: float(row["distance_km"]))}


def evaluate_clinical_safety(
    db: Session, user: AuthenticatedUser, payload: ClinicalSafetyInput
) -> dict[str, object]:
    result = evaluate_checkout_safety(
        db=db, user_id=user.uid, cart_salts=payload.salts, patient_egfr=None
    )
    return summarize_checkout_safety(result)


def prepare_clinic_cart(
    payload: ClinicCartInput,
) -> dict[str, object]:
    if any(schedule_x_blocks_online_order(item.schedule) for item in payload.items):
        raise HTTPException(
            status_code=422,
            detail="Schedule X medicines cannot be prepared as an online refill cart.",
        )
    return {
        "status": "blocked_unverified_source",
        "clinic_id": payload.clinic_id,
        "prescription_reference_received": True,
        "items": [],
        "message": ABSTAIN_CLINIC_SOURCE,
        "requires_patient_consent": True,
    }


def audit_store_readiness(db: Session, user: AuthenticatedUser) -> dict[str, object]:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Only a verified store owner can inspect store readiness.")
    store = db.get(Store, user.uid)
    if store is None:
        raise HTTPException(status_code=404, detail="Store profile was not found.")
    return evaluate_store_readiness(db, user.uid)


def _dispatch_tool(
    db: Session, user: AuthenticatedUser, tool_name: str, raw_arguments: dict[str, object]
) -> dict[str, object]:
    try:
        payload = _ARGUMENT_MODELS[tool_name].model_validate(raw_arguments)
    except ValidationError as error:
        raise HTTPException(status_code=422, detail=error.errors()) from error

    if tool_name == "mcp_check_local_stock":
        _require_patient_ai_consent(db, user)
        return check_local_stock(db, payload)
    if tool_name == "mcp_evaluate_clinical_safety":
        _require_patient_ai_consent(db, user)
        return evaluate_clinical_safety(db, user, payload)
    if tool_name == "mcp_prepare_clinic_cart":
        _require_patient_ai_consent(db, user)
        return prepare_clinic_cart(payload)
    if tool_name == "mcp_audit_store_readiness":
        return audit_store_readiness(db, user)
    raise HTTPException(status_code=404, detail="Unknown MCP tool.")


@router.get("/manifest")
def get_tool_manifest(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, object]:
    return {
        "protocol": "MCP-compatible",
        "tools": [
            {
                "name": name,
                "input_schema": model.model_json_schema(),
            }
            for name, model in _ARGUMENT_MODELS.items()
        ],
        "caller_role": user.role,
    }


@router.post("/call")
def call_tool(
    body: ToolCallInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_db),
) -> dict[str, object]:
    _set_identity_context(db, user)
    _audit_tool_call(db, user, body.tool_name, sorted(body.arguments))
    _set_identity_context(db, user)
    result = _dispatch_tool(db, user, body.tool_name, body.arguments)
    db.commit()
    return {"tool_name": body.tool_name, "result": result}
