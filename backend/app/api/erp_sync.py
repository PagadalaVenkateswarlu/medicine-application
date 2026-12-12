from __future__ import annotations

import hashlib
import json
from decimal import Decimal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db
from app.feature_flags import require_feature
from app.models import Medicine

router = APIRouter(prefix="/api/store/erp", tags=["pharmacy ERP"])


class InventorySyncItem(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    medicine_id: int = Field(gt=0)
    stock: int = Field(ge=0, le=1_000_000)
    price: Decimal | None = Field(default=None, ge=0, le=100_000_000)


class InventorySyncInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    provider_code: str = Field(min_length=1, max_length=80)
    idempotency_key: str = Field(min_length=8, max_length=128)
    items: list[InventorySyncItem] = Field(min_length=1, max_length=1000)


@router.post("/sync-inventory", status_code=status.HTTP_200_OK)
def sync_inventory(
    body: InventorySyncInput,
    user: AuthenticatedUser = Depends(require_owner),
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("erp_sync")
    medicine_ids = [item.medicine_id for item in body.items]
    if len(set(medicine_ids)) != len(medicine_ids):
        raise HTTPException(status_code=422, detail="Each medicine may appear only once per sync.")
    provider_code = body.provider_code.strip().lower()
    if not provider_code or any(not (char.isalnum() or char in "-_.") for char in provider_code):
        raise HTTPException(status_code=422, detail="Provider code contains unsupported characters.")
    canonical_payload = json.dumps(
        {
            "provider_code": provider_code,
            "items": [
                {
                    "medicine_id": item.medicine_id,
                    "stock": item.stock,
                    "price": format(item.price.normalize(), "f") if item.price is not None else None,
                }
                for item in body.items
            ],
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    payload_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()

    prior = db.execute(
        text(
            """
            SELECT updated_count, payload_hash
            FROM erp_sync_runs
            WHERE owner_uid = :owner_uid AND idempotency_key = :idempotency_key
            """
        ),
        {"owner_uid": user.uid, "idempotency_key": body.idempotency_key},
    ).first()
    if prior is not None:
        if prior.payload_hash != payload_hash:
            raise HTTPException(status_code=409, detail="This idempotency key was already used for different inventory data.")
        db.commit()
        return {
            "status": "already_applied",
            "updated_count": prior.updated_count,
            "idempotent_replay": True,
        }

    medicines = db.scalars(
        select(Medicine).where(
            Medicine.owner_id == user.uid,
            Medicine.id.in_(medicine_ids),
        )
    ).all()
    if len(medicines) != len(medicine_ids):
        raise HTTPException(status_code=404, detail="One or more inventory items are not owned by this store.")

    inserted = db.execute(
        text(
            """
            INSERT INTO erp_sync_runs
                (id, owner_uid, provider_code, idempotency_key, payload_hash, updated_count)
            VALUES (:id, :owner_uid, :provider_code, :idempotency_key, :payload_hash, :updated_count)
            ON CONFLICT (owner_uid, idempotency_key) DO NOTHING
            RETURNING id
            """
        ),
        {
            "id": uuid4(),
            "owner_uid": user.uid,
            "provider_code": provider_code,
            "idempotency_key": body.idempotency_key,
            "payload_hash": payload_hash,
            "updated_count": len(body.items),
        },
    ).scalar_one_or_none()
    if inserted is None:
        prior_record = db.execute(
            text(
                """
                SELECT updated_count, payload_hash FROM erp_sync_runs
                WHERE owner_uid = :owner_uid AND idempotency_key = :idempotency_key
                """
            ),
            {"owner_uid": user.uid, "idempotency_key": body.idempotency_key},
        ).first()
        if prior_record is None:
            raise HTTPException(status_code=503, detail="Inventory sync idempotency state could not be verified.")
        if prior_record.payload_hash != payload_hash:
            raise HTTPException(status_code=409, detail="This idempotency key was already used for different inventory data.")
        db.commit()
        return {
            "status": "already_applied",
            "updated_count": prior_record.updated_count,
            "idempotent_replay": True,
        }
    for item in body.items:
        values: dict[str, object] = {"stock": item.stock}
        assignments = ["stock = :stock"]
        if item.price is not None:
            values["price"] = item.price
            assignments.append("price = :price")
        values.update({"owner_uid": user.uid, "medicine_id": item.medicine_id})
        db.execute(
            text(
                f"UPDATE medicines SET {', '.join(assignments)} "
                "WHERE owner_id = :owner_uid AND id = :medicine_id"
            ),
            values,
        )
    db.execute(
        text(
            """
            INSERT INTO audit_events
                (owner_id, actor_id, event_type, collection, record_count, verification_method)
            VALUES (:owner_uid, :actor_uid, 'inventory.erp_sync', :provider_code, :record_count, 'identity_platform')
            """
        ),
        {
            "owner_uid": user.uid,
            "actor_uid": user.uid,
            "provider_code": provider_code,
            "record_count": len(body.items),
        },
    )
    db.commit()
    return {
        "status": "applied",
        "updated_count": len(body.items),
        "idempotent_replay": False,
    }
