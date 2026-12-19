from __future__ import annotations

import math
import os
from datetime import datetime, timezone
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, get_current_user, require_owner
from app.database import get_db, get_tenant_db
from app.feature_flags import require_feature, require_staging_synthetic_identity, require_synthetic_test_identity
from app.models import OnlineOrder, Shipment, Store

router = APIRouter(tags=["orders and shipments"])


class SimulatedShipmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    cold_chain_required: bool = False


class ColdChainTelemetryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    telemetry_json: list[dict[str, object]] = Field(min_length=1, max_length=5000)


def evaluate_cold_chain_samples(samples: list[dict[str, object]]) -> tuple[bool, float]:
    sorted_samples = sorted(samples, key=lambda sample: str(sample.get("timestamp") or ""))
    breach_minutes = 0.0
    out_start = None
    for sample in sorted_samples:
        try:
            temperature = float(sample["temperature_c"])
            timestamp = datetime.fromisoformat(str(sample["timestamp"]).replace("Z", "+00:00"))
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError("Telemetry requires timestamp and temperature_c.") from error
        if temperature < 2.0 or temperature > 8.0:
            if out_start is None:
                out_start = timestamp
            breach_minutes = max(
                breach_minutes,
                (timestamp - out_start).total_seconds() / 60.0,
            )
        else:
            out_start = None
    return breach_minutes > 30.0, breach_minutes


def _telemetry_mode() -> str:
    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    mode = os.environ.get("LOGISTICS_TELEMETRY_MODE")
    if mode is None:
        mode = "simulated_gps" if environment in {"development", "test"} else "disabled"
    mode = mode.strip().casefold()
    if mode not in {"simulated_gps", "provider", "disabled"}:
        raise HTTPException(
            status_code=503,
            detail="LOGISTICS_TELEMETRY_MODE must be simulated_gps, provider, or disabled.",
        )
    return mode


@router.post(
    "/api/orders/{order_id}/shipments",
    status_code=status.HTTP_201_CREATED,
)
def create_simulated_shipment(
    order_id: int,
    body: SimulatedShipmentInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("logistics")
    if _telemetry_mode() != "simulated_gps":
        raise HTTPException(
            status_code=503,
            detail="No approved live dispatch provider is configured.",
        )
    require_synthetic_test_identity(user)
    order = db.scalar(
        select(OnlineOrder)
        .where(OnlineOrder.owner_id == user.uid, OnlineOrder.id == order_id)
        .with_for_update()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Confirmed order not found.")
    if getattr(order, "fulfillment_preference", "home_delivery") != "home_delivery":
        raise HTTPException(
            status_code=409,
            detail="Counter pickup requests cannot create a delivery shipment.",
        )
    if order.status != "confirmed":
        raise HTTPException(
            status_code=409,
            detail="A shipment preview can only be created for an order confirmed by the store.",
        )
    cold_chain_required_by_item = any(
        isinstance(item, dict) and item.get("storage_type") == "COLD_CHAIN"
        for item in (order.items or [])
    )
    if cold_chain_required_by_item and not body.cold_chain_required:
        raise HTTPException(
            status_code=409,
            detail="This shipment preview must be marked for cold-chain handling.",
        )
    existing = db.scalar(select(Shipment).where(Shipment.order_id == order.id))
    if existing is not None:
        if existing.cold_chain_required != body.cold_chain_required:
            raise HTTPException(status_code=409, detail="This order already has a shipment with different cold-chain settings.")
        return {
            "shipment_id": str(existing.id),
            "status": existing.status,
            "mode": "simulated_gps",
            "synthetic": True,
            "idempotent_replay": True,
        }

    store = db.get(Store, user.uid)
    if store is None or store.latitude is None or store.longitude is None:
        raise HTTPException(
            status_code=409,
            detail="Add pickup coordinates to the store profile before creating a shipment preview.",
        )
    drop_latitude, drop_longitude = _synthetic_drop_coordinates(
        order.id,
        store.latitude,
        store.longitude,
    )
    shipment = Shipment(
        id=uuid4(),
        order_id=order.id,
        owner_id=user.uid,
        customer_uid=order.customer_uid,
        pickup_latitude=store.latitude,
        pickup_longitude=store.longitude,
        drop_latitude=drop_latitude,
        drop_longitude=drop_longitude,
        cold_chain_required=body.cold_chain_required,
        status="OUT_FOR_DELIVERY",
    )
    db.add(shipment)
    db.commit()
    return {
        "shipment_id": str(shipment.id),
        "status": shipment.status,
        "mode": "simulated_gps",
        "synthetic": True,
        "idempotent_replay": False,
    }


@router.post("/api/shipments/{shipment_id}/evaluate-cold-chain")
def evaluate_cold_chain(
    shipment_id: UUID,
    body: ColdChainTelemetryInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("logistics")
    shipment = db.scalar(
        select(Shipment).where(
            Shipment.id == shipment_id,
            Shipment.owner_id == user.uid,
        )
    )
    if shipment is None:
        raise HTTPException(status_code=404, detail="Shipment not found.")
    if not shipment.cold_chain_required:
        return {
            "breach": False,
            "status": shipment.status,
            "replacement_workflow": "not_required",
            "requires_human_verification": True,
            "confidence_score": 1.0,
        }

    try:
        breach, breach_minutes = evaluate_cold_chain_samples(body.telemetry_json)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if breach:
        shipment.status = "COLD_CHAIN_BREACH"
        shipment.telemetry_json = {"samples": body.telemetry_json, "breach_minutes": breach_minutes}
        db.commit()
    else:
        shipment.telemetry_json = {"samples": body.telemetry_json, "breach_minutes": breach_minutes}
        db.commit()
    return {
        "breach": breach,
        "status": shipment.status,
        "out_of_range_minutes": round(breach_minutes, 1),
        "replacement_workflow": "replacement_required" if breach else "none",
        "automatic_delivery_completion_blocked": breach,
        "requires_human_verification": True,
        "confidence_score": 0.95,
        "disclaimer": "Telemetry is only a draft operational signal; replacement requires authorized pharmacotherapy/logistics review.",
    }


@router.get("/api/shipments/{shipment_id}/telemetry")
def get_shipment_telemetry(
    shipment_id: UUID,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_staging_synthetic_identity(user)
    db.execute(
        text(
            "SELECT set_config('app.user_id', :user_id, true), "
            "set_config('app.actor_id', :actor_id, true)"
        ),
        {"user_id": user.uid, "actor_id": user.actor_uid or user.uid},
    )
    shipment = db.get(Shipment, shipment_id)
    if shipment is None:
        raise HTTPException(status_code=404, detail="Shipment not found.")
    if shipment.status != "OUT_FOR_DELIVERY":
        raise HTTPException(status_code=409, detail="This shipment is not out for delivery.")

    mode = _telemetry_mode()
    if mode == "disabled":
        raise HTTPException(status_code=503, detail="Shipment telemetry is not configured.")
    if mode == "provider":
        raise HTTPException(
            status_code=503,
            detail="No verified Shadowfax, Porter, or Shiprocket telemetry adapter is configured.",
        )
    require_synthetic_test_identity(user)

    return _simulated_telemetry(shipment, datetime.now(timezone.utc))


def _simulated_telemetry(
    shipment: Shipment,
    now: datetime,
) -> dict[str, object]:
    created_at = shipment.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    distance_km = _distance_km(
        (shipment.pickup_latitude, shipment.pickup_longitude),
        (shipment.drop_latitude, shipment.drop_longitude),
    )
    duration_seconds = max(600, min(5400, int(distance_km * 180)))
    elapsed_seconds = max(0, (now - created_at).total_seconds())
    progress = min(1.0, elapsed_seconds / duration_seconds)
    response: dict[str, object] = {
        "shipment_id": str(shipment.id),
        "status": "OUT_FOR_DELIVERY",
        "mode": "simulated_gps",
        "synthetic": True,
        "latitude": round(
            shipment.pickup_latitude
            + (shipment.drop_latitude - shipment.pickup_latitude) * progress,
            6,
        ),
        "longitude": round(
            shipment.pickup_longitude
            + (shipment.drop_longitude - shipment.pickup_longitude) * progress,
            6,
        ),
        "eta_minutes": max(1, math.ceil((duration_seconds - elapsed_seconds) / 60)),
        "cold_chain_temp_c": 4.2 if shipment.cold_chain_required else None,
        "updated_at": now.isoformat(),
        "disclaimer": "Interpolated synthetic GPS only. No rider, delivery, or cold-chain sensor is connected.",
    }
    return response


def _distance_km(origin: tuple[float, float], destination: tuple[float, float]) -> float:
    lat1, lng1 = map(math.radians, origin)
    lat2, lng2 = map(math.radians, destination)
    delta_lat = lat2 - lat1
    delta_lng = lng2 - lng1
    haversine = (
        math.sin(delta_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lng / 2) ** 2
    )
    return 6371 * 2 * math.asin(math.sqrt(haversine))


def _synthetic_drop_coordinates(
    order_id: int,
    pickup_latitude: float,
    pickup_longitude: float,
) -> tuple[float, float]:
    latitude_offset = 0.003 + (order_id % 5) * 0.001
    longitude_offset = -0.003 + (order_id % 7) * 0.001
    return (
        max(-90.0, min(90.0, pickup_latitude + latitude_offset)),
        max(-180.0, min(180.0, pickup_longitude + longitude_offset)),
    )
