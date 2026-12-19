from __future__ import annotations

import os
import re
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import (
    require_feature,
    require_synthetic_test_identity,
)
from app.jobs.cdsco_sync import evaluate_checkout_safety
from app.services.logistics_router import group_by_store, synthetic_delivery_quote
from app.services.provider_adapters import adapter_mode

router = APIRouter(tags=["logistics"])


def _atomic_stock_reservation_enabled() -> bool:
    value = os.environ.get("ENABLE_ATOMIC_STOCK_RESERVATION", "true").strip().casefold()
    if value in {"1", "true", "yes", "on"}:
        return True
    if value in {"0", "false", "no", "off"}:
        return False
    raise HTTPException(
        status_code=503,
        detail="ENABLE_ATOMIC_STOCK_RESERVATION must be a boolean value.",
    )


class SplitOrderItem(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    store_id: str = Field(min_length=1, max_length=128)
    medicine_id: int = Field(gt=0)
    quantity: int = Field(ge=1, le=100)


class SplitOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    customer_name: str = Field(min_length=1, max_length=100)
    customer_phone: str = Field(min_length=7, max_length=32)
    delivery_address: str | None = Field(default=None, max_length=600)
    pickup_mode: Literal["DELIVERY", "CLICK_AND_PICK"] = "DELIVERY"
    patient_egfr: float | None = Field(default=None, ge=0, le=250)
    items: list[SplitOrderItem] = Field(min_length=2, max_length=40)

    @model_validator(mode="after")
    def validate_fulfillment_address(self):
        if self.pickup_mode == "DELIVERY" and not (self.delivery_address or '').strip():
            raise ValueError("delivery_address is required for DELIVERY.")
        if self.pickup_mode == "CLICK_AND_PICK":
            self.delivery_address = None
        return self


class DeliveryQuoteInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    tier: Literal["local", "pan_india"]
    origin_lat: float = Field(ge=-90, le=90)
    origin_lng: float = Field(ge=-180, le=180)
    destination_lat: float = Field(ge=-90, le=90)
    destination_lng: float = Field(ge=-180, le=180)
    cold_chain_required: bool = False


@router.post("/api/orders/split", status_code=status.HTTP_201_CREATED)
def create_split_orders(
    body: SplitOrderInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("logistics")
    if not body.customer_name.strip() or not body.customer_phone.strip():
        raise HTTPException(status_code=422, detail="Customer contact details cannot be blank.")
    if body.pickup_mode == "DELIVERY" and not (body.delivery_address or '').strip():
        raise HTTPException(status_code=422, detail="Delivery address cannot be blank.")
    if len({item.medicine_id for item in body.items}) != len(body.items):
        raise HTTPException(status_code=422, detail="Each medicine may appear only once in a split order.")

    reserve_stock = _atomic_stock_reservation_enabled()
    lock_clause = "FOR UPDATE OF medicine" if reserve_stock else ""
    medicine_rows = db.execute(
        text(
            f"""
            SELECT medicine.id, medicine.owner_id, medicine.name, medicine.generic,
                   medicine.category, medicine.prescription_required, medicine.stock,
                   medicine.reserved_qty, medicine.public_listed,
                   store.store_name, store.region
            FROM medicines AS medicine
            JOIN stores AS store ON store.id = medicine.owner_id
            WHERE medicine.id = ANY(:medicine_ids)
              AND store.public_storefront_enabled IS TRUE
            ORDER BY medicine.id
            {lock_clause}
            """
        ),
        {"medicine_ids": [item.medicine_id for item in body.items]},
    ).mappings().all()
    by_id = {int(row["id"]): row for row in medicine_rows}
    if len(by_id) != len(body.items):
        raise HTTPException(status_code=404, detail="One or more requested medicines are unavailable.")

    enriched: list[dict[str, object]] = []
    for item in body.items:
        row = by_id[item.medicine_id]
        if not row["public_listed"] or row["owner_id"] != item.store_id:
            raise HTTPException(status_code=404, detail="One or more requested medicines are unavailable.")
        if reserve_stock and int(row["stock"]) - int(row["reserved_qty"]) < item.quantity:
            raise HTTPException(
                status_code=409,
                detail=f"{row['name']} does not have enough unreserved stock.",
            )
        category = str(row["category"] or "").strip()
        if re.fullmatch(r"(?:schedule[\s-]*)?x", category, flags=re.IGNORECASE):
            raise HTTPException(
                status_code=403,
                detail="Schedule X medicines cannot be ordered online.",
            )
        schedule_type = (
            "H1" if category.casefold().startswith("schedule h1")
            else "H" if bool(row["prescription_required"])
            else "OTC"
        )
        enriched.append(
            {
                "store_id": str(row["owner_id"]),
                "medicine_id": item.medicine_id,
                "name": str(row["name"]),
                "salt_name": str(row["generic"] or ""),
                "schedule_type": schedule_type,
                "quantity": item.quantity,
                "store_name": str(row["store_name"] or ""),
                "region": str(row["region"] or ""),
                "requires_review": bool(row["prescription_required"]) or schedule_type in {"H", "H1"},
            }
        )
    grouped = group_by_store(enriched, lambda item: str(item["store_id"]))
    if len(grouped) < 2:
        raise HTTPException(status_code=422, detail="A split order must include at least two stores.")

    salts = [str(item["salt_name"]) for item in enriched if item["salt_name"]]
    safety_result = evaluate_checkout_safety(
        db=db,
        user_id=user.uid,
        cart_salts=salts,
        patient_egfr=body.patient_egfr,
    )
    requires_review = safety_result["requires_pharmacist_review"] or any(
        bool(item["requires_review"]) for item in enriched
    )
    guardrail_status = "FLAGGED_PHARMACIST_REVIEW" if requires_review else "PASSED"
    encrypted_name = field_encryptor.encrypt_field(body.customer_name.strip())
    encrypted_phone = field_encryptor.encrypt_field(body.customer_phone.strip())
    encrypted_address = field_encryptor.encrypt_field((body.delivery_address or '').strip())
    order_group_id = uuid4()
    created_orders: list[dict[str, str]] = []

    for store_id, items in grouped.items():
        store = by_id[int(items[0]["medicine_id"])]
        pickup_token = f"MVD-{uuid4().hex[:12].upper()}-{str(store_id)[-6:]}" if body.pickup_mode == "CLICK_AND_PICK" else None
        if str(store["owner_id"]) != store_id:
            raise HTTPException(status_code=409, detail="Store ownership changed during order validation.")
        if reserve_stock:
            for item in items:
                db.execute(
                    text(
                        "SELECT set_config('app.stock_reservation_medicine_id', :medicine_id, true), "
                        "set_config('app.stock_reservation_owner_id', :owner_id, true), "
                        "set_config('app.stock_reservation_customer_uid', :customer_uid, true)"
                    ),
                    {
                        "medicine_id": str(item["medicine_id"]),
                        "owner_id": store_id,
                        "customer_uid": user.uid,
                    },
                )
                reservation = db.execute(
                    text(
                        """
                        UPDATE medicines
                        SET reserved_qty = reserved_qty + :quantity
                        WHERE id = :medicine_id
                          AND owner_id = :owner_id
                          AND stock - reserved_qty >= :quantity
                        """
                    ),
                    {
                        "quantity": item["quantity"],
                        "medicine_id": item["medicine_id"],
                        "owner_id": store_id,
                    },
                )
                if reservation.rowcount != 1:
                    raise HTTPException(
                        status_code=409,
                        detail=f"{item['name']} no longer has enough unreserved stock.",
                    )
        result = db.execute(
            text(
                """
                INSERT INTO online_orders (
                    owner_id, customer_uid, customer_email, store_name, region,
                    customer_name, customer_phone, delivery_address, items,
                    customer_notice_version, customer_name_enc, customer_phone_enc,
                    delivery_address_enc, clinical_guardrail_status, payment_status,
                    requires_pharmacist_review, order_group_id, stock_reserved,
                    fulfillment_preference, pickup_token
                )
                VALUES (
                    :owner_id, :customer_uid, '', :store_name, :region,
                    '', '', '', :items, '2026-12-05-v2', :customer_name_enc,
                    :customer_phone_enc, :delivery_address_enc, :guardrail_status,
                    'UNPAID', :requires_review, :order_group_id, :stock_reserved,
                    :fulfillment_preference, :pickup_token
                )
                RETURNING id
                """
            ),
            {
                "owner_id": store_id,
                "customer_uid": user.uid,
                "store_name": store["store_name"] or "",
                "region": store["region"] or "",
                "items": [
                    {
                        "drug_id": item["medicine_id"],
                        "medicine": item["name"],
                        "salt_name": item["salt_name"],
                        "schedule_type": item["schedule_type"],
                        "quantity": item["quantity"],
                    }
                    for item in items
                ],
                "customer_name_enc": encrypted_name,
                "customer_phone_enc": encrypted_phone,
                "delivery_address_enc": encrypted_address,
                "guardrail_status": guardrail_status,
                "requires_review": requires_review,
                "order_group_id": order_group_id,
                "stock_reserved": reserve_stock,
                "fulfillment_preference": "store_pickup" if body.pickup_mode == "CLICK_AND_PICK" else "home_delivery",
                "pickup_token": pickup_token,
            },
        )
        order_id = str(result.scalar_one())
        created_orders.append({
            "store_id": store_id,
            "order_id": order_id,
            "pickup_token": pickup_token,
        })

    db.commit()
    return {
        "order_group_id": str(order_group_id),
        "orders": created_orders,
        "clinical_guardrail_status": guardrail_status,
        "requires_pharmacist_review": requires_review,
        "stock_reserved": reserve_stock,
        "payment_status": "UNPAID",
        "safety_alerts": safety_result["alerts"],
        "delivery_booking_created": False,
    }


@router.post("/api/logistics/quote")
def quote_delivery(
    body: DeliveryQuoteInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
) -> dict[str, object]:
    require_feature("logistics")
    if adapter_mode("logistics") != "synthetic":
        raise HTTPException(
            status_code=503,
            detail="No approved delivery provider is configured; dispatch is unavailable.",
        )
    require_synthetic_test_identity(user)
    try:
        return synthetic_delivery_quote(
            body.tier,
            (body.origin_lat, body.origin_lng),
            (body.destination_lat, body.destination_lng),
            body.cold_chain_required,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
