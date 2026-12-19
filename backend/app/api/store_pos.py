from __future__ import annotations

import logging
import unicodedata
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.ai_safety import schedule_x_blocks_online_order
from app.auth import AuthenticatedUser, get_current_user
from app.database import get_tenant_db
from app.models import MasterMedicineCatalog, Medicine, MedicineBatch, Sale
from app.services.fefo_allocator import (
    InsufficientBatchStockError,
    allocate_fefo_units,
)
from app.services.master_catalog import catalog_identity_key
from app.services.pos_checkout import (
    SUPPORTED_GST_SLABS,
    calculate_inclusive_tax,
    format_money,
    loose_unit_rate,
    round_gross_amount,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/store/pos", tags=["store POS"])
_INDIA_TZ = ZoneInfo("Asia/Kolkata")


class PrescriberDetails(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=160)
    registration_number: str = Field(min_length=1, max_length=80)

    @field_validator("name", "registration_number")
    @classmethod
    def trim_required_value(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Prescriber details may not be blank.")
        return normalized


class PosCheckoutLine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    medicine_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=100_000)
    unit: Literal["tablet", "strip"] = "tablet"
    prescriber: PrescriberDetails | None = None


class PosCheckoutInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[PosCheckoutLine] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def require_unique_medicines(self) -> "PosCheckoutInput":
        ids = [item.medicine_id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Each medicine may appear only once in a checkout.")
        return self


def _require_pos_operator(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    if user.role == "owner":
        return user
    if user.role == "staff" and "sales" in (user.staff_permissions or ()):
        return user
    raise HTTPException(
        status_code=403,
        detail="Store sales permission is required for POS checkout.",
    )


def _category_schedule(category: str | None) -> str | None:
    normalized = "".join(
        character
        for character in unicodedata.normalize("NFKC", category or "").upper()
        if character.isalnum()
    )
    if schedule_x_blocks_online_order(normalized):
        return "X"
    if normalized in {"H1", "SCHEDULEH1"}:
        return "H1"
    if normalized in {"H", "SCHEDULEH"}:
        return "H"
    return None


def _resolve_schedule(
    medicine: Medicine,
    catalog: MasterMedicineCatalog | None,
) -> tuple[str, bool]:
    category_schedule = _category_schedule(medicine.category)
    if category_schedule == "X":
        raise HTTPException(
            status_code=403,
            detail="Schedule X medicines are blocked from POS checkout.",
        )
    if catalog is not None and not catalog.is_active:
        raise HTTPException(
            status_code=403,
            detail="This catalogue entry is quarantined or inactive; checkout is blocked pending review.",
        )
    if catalog is not None and catalog.schedule_type in {"OTHER", "UNKNOWN"}:
        raise HTTPException(
            status_code=403,
            detail="This medicine has no reviewed schedule classification; checkout is blocked.",
        )

    catalog_schedule = catalog.schedule_type if catalog is not None else None
    schedule_type = (
        catalog_schedule
        if catalog_schedule in {"H", "H1"}
        else category_schedule
        if category_schedule in {"H", "H1"}
        else "UNKNOWN"
        if medicine.prescription_required
        else catalog_schedule or "UNKNOWN"
    )
    if schedule_x_blocks_online_order(schedule_type):
        raise HTTPException(
            status_code=403,
            detail="Schedule X medicines are blocked from POS checkout.",
        )
    requires_prescriber = (
        schedule_type in {"H", "H1"} or medicine.prescription_required
    )
    return schedule_type, requires_prescriber


def _money_total(rows: list[dict[str, object]], field: str) -> Decimal:
    values: list[Decimal] = []
    for row in rows:
        value = row[field]
        if not isinstance(value, Decimal):
            raise TypeError(f"{field} must contain Decimal values.")
        values.append(value)
    return sum(values, Decimal("0.00"))


@router.post("/checkout", status_code=201)
def checkout_pos(
    body: PosCheckoutInput,
    user: Annotated[AuthenticatedUser, Depends(_require_pos_operator)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    requested_ids = sorted(item.medicine_id for item in body.items)
    try:
        medicines = db.scalars(
            select(Medicine)
            .where(
                Medicine.owner_id == user.uid,
                Medicine.id.in_(requested_ids),
            )
            .order_by(Medicine.id)
            .with_for_update()
        ).all()
        by_id = {medicine.id: medicine for medicine in medicines}
        if len(by_id) != len(requested_ids):
            raise HTTPException(
                status_code=404,
                detail="One or more medicines are not available in this store.",
            )

        sale_reference = f"POS-{uuid4().hex}"
        today = datetime.now(_INDIA_TZ).date()
        sale_rows: list[dict[str, object]] = []
        response_lines: list[dict[str, object]] = []

        for item in sorted(body.items, key=lambda line: line.medicine_id):
            medicine = by_id[item.medicine_id]
            catalog = None
            if medicine.generic.strip() and medicine.strength and medicine.strength.strip():
                key = catalog_identity_key(
                    medicine.name,
                    medicine.generic,
                    medicine.strength,
                )
                catalog = db.scalar(
                    select(MasterMedicineCatalog).where(
                        MasterMedicineCatalog.catalog_key == key
                    )
                )
            schedule_type, requires_prescriber = _resolve_schedule(medicine, catalog)
            if requires_prescriber:
                if user.role != "owner":
                    raise HTTPException(
                        status_code=403,
                        detail="Only the store owner may record a prescription-required POS sale.",
                    )
                if item.prescriber is None:
                    raise HTTPException(
                        status_code=422,
                        detail="Prescriber name and registration number are required for this medicine.",
                    )

            eligible_batches = db.scalars(
                select(MedicineBatch)
                .where(
                    MedicineBatch.store_id == user.uid,
                    MedicineBatch.medicine_id == medicine.id,
                    MedicineBatch.expiry_date > today + timedelta(days=30),
                    MedicineBatch.is_recalled.is_(False),
                    MedicineBatch.total_loose_units > 0,
                )
                .order_by(
                    MedicineBatch.expiry_date,
                    MedicineBatch.batch_number,
                    MedicineBatch.id,
                )
                .with_for_update()
            ).all()
            if not eligible_batches:
                raise HTTPException(
                    status_code=409,
                    detail="No non-recalled batch with more than 30 days to expiry is available.",
                )
            pack_sizes = {batch.units_per_strip for batch in eligible_batches}
            if len(pack_sizes) > 1:
                raise HTTPException(
                    status_code=409,
                    detail="Batch pack sizes disagree; reconcile inventory before checkout.",
                )
            unsupported_slab = next(
                (batch.gst_slab for batch in eligible_batches if batch.gst_slab not in SUPPORTED_GST_SLABS),
                None,
            )
            if unsupported_slab is not None:
                raise HTTPException(
                    status_code=422,
                    detail="A batch has an unsupported GST slab; no stock was deducted.",
                )

            loose_units = (
                item.quantity * next(iter(pack_sizes))
                if item.unit == "strip"
                else item.quantity
            )
            try:
                allocations = allocate_fefo_units(
                    db,
                    store_id=user.uid,
                    medicine_id=medicine.id,
                    requested_units=loose_units,
                    as_of=today,
                )
            except InsufficientBatchStockError as error:
                raise HTTPException(status_code=409, detail=str(error)) from error

            line_allocations: list[dict[str, object]] = []
            for allocation in allocations:
                batch = db.get(MedicineBatch, allocation.batch_id)
                if batch is None:
                    raise HTTPException(
                        status_code=409,
                        detail="Batch inventory changed during checkout; retry after review.",
                    )
                unit_rate = loose_unit_rate(batch.mrp, batch.units_per_strip)
                gross_amount = round_gross_amount(
                    (batch.mrp / batch.units_per_strip) * allocation.units
                )
                taxable, cgst, sgst = calculate_inclusive_tax(
                    gross_amount,
                    batch.gst_slab,
                )
                item_details = item.prescriber
                sale = Sale(
                    owner_id=user.uid,
                    reference=sale_reference,
                    medicine_id=medicine.id,
                    medicine_name=medicine.name,
                    company=medicine.company,
                    quantity=allocation.units,
                    unit_price=unit_rate,
                    quantity_unit="tablet",
                    amount=gross_amount,
                    gst_slab=batch.gst_slab,
                    batch_id=allocation.batch_id,
                    batch_number_snapshot=allocation.batch_number,
                    batch_expiry_snapshot=allocation.expiry_date,
                    schedule_type=schedule_type,
                    prescriber_name=item_details.name if item_details else None,
                    prescriber_registration_number=(
                        item_details.registration_number if item_details else None
                    ),
                    taxable_amount=taxable,
                    cgst_amount=cgst,
                    sgst_amount=sgst,
                )
                db.add(sale)
                allocation_row: dict[str, object] = {
                    "batch_id": allocation.batch_id,
                    "batch_number": allocation.batch_number,
                    "expiry_date": allocation.expiry_date.isoformat(),
                    "loose_units": allocation.units,
                    "gst_slab": format(batch.gst_slab, ".2f"),
                    "gross_amount": format_money(gross_amount),
                    "taxable_amount": format_money(taxable),
                    "cgst": format_money(cgst),
                    "sgst": format_money(sgst),
                }
                sale_rows.append(
                    {
                        "gross_amount": gross_amount,
                        "taxable_amount": taxable,
                        "cgst": cgst,
                        "sgst": sgst,
                    }
                )
                line_allocations.append(allocation_row)

            response_lines.append(
                {
                    "medicine_id": medicine.id,
                    "medicine_name": medicine.name,
                    "requested_quantity": item.quantity,
                    "requested_unit": item.unit,
                    "loose_units_deducted": loose_units,
                    "schedule_type": schedule_type,
                    "allocations": line_allocations,
                }
            )

        db.commit()
        return {
            "reference": sale_reference,
            "items": response_lines,
            "totals": {
                "gross_amount": format_money(_money_total(sale_rows, "gross_amount")),
                "taxable_amount": format_money(_money_total(sale_rows, "taxable_amount")),
                "cgst": format_money(_money_total(sale_rows, "cgst")),
                "sgst": format_money(_money_total(sale_rows, "sgst")),
            },
            "payment_collected": False,
            "tax_note": (
                "CGST/SGST are split from the recorded GST-inclusive batch MRP using the "
                "batch slab. Confirm tax classification, place of supply, and invoice "
                "treatment with a qualified tax professional."
            ),
        }
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Batch POS checkout failed for store %s.", user.uid)
        raise HTTPException(
            status_code=503,
            detail="POS checkout could not be completed; no sale was confirmed.",
        ) from error
