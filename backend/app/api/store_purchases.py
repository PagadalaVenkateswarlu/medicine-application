from __future__ import annotations

import logging
import re
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated, Literal
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.store_compliance_audit import (
    _ALLOWED_INVOICE_MEDIA_TYPES,
    _MAX_INVOICE_IMAGE_BYTES,
    extract_supplier_invoice_text,
)
from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db
from app.feature_flags import require_feature
from app.models import Medicine, MedicineBatch, Purchase
from app.services.pos_checkout import SUPPORTED_GST_SLABS, format_money
from app.services.supplier_invoice_parser import parse_supplier_invoice_text

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/store/purchases", tags=["store purchases"])
_INDIA_TZ = ZoneInfo("Asia/Kolkata")


class BatchIntakeLine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    medicine_id: int = Field(gt=0)
    batch_number: str = Field(min_length=1, max_length=80)
    expiry_date: date
    mrp_per_strip: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    purchase_rate_per_strip: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    gst_slab: Decimal = Field(ge=0, le=18, max_digits=5, decimal_places=2)
    hsn_code: str | None = Field(default=None, max_length=16)
    units_per_strip: int = Field(gt=0, le=10_000)
    quantity: int = Field(gt=0, le=100_000)
    quantity_unit: Literal["strip", "tablet"] = "strip"

    @field_validator("batch_number")
    @classmethod
    def normalize_batch_number(cls, value: str) -> str:
        normalized = value.strip().upper()
        if not normalized:
            raise ValueError("Batch number may not be blank.")
        if not re.fullmatch(r"[A-Z0-9][A-Z0-9./-]{0,79}", normalized):
            raise ValueError("Batch number contains unsupported characters.")
        return normalized

    @field_validator("gst_slab")
    @classmethod
    def validate_gst_slab(cls, value: Decimal) -> Decimal:
        if value not in SUPPORTED_GST_SLABS:
            raise ValueError("GST slab must be 0, 5, 12, or 18.")
        return value

    @field_validator("hsn_code")
    @classmethod
    def validate_hsn_code(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else None
        if normalized and not re.fullmatch(r"(?:\d{4}|\d{6}|\d{8})", normalized):
            raise ValueError("HSN code must contain 4, 6, or 8 digits.")
        return normalized or None


class BatchIntakeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    invoice_reference: str | None = Field(default=None, max_length=40)
    confirm_import: bool = False
    batches: list[BatchIntakeLine] = Field(min_length=1, max_length=100)

    @field_validator("invoice_reference")
    @classmethod
    def normalize_invoice_reference(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else None
        return normalized or None

    @model_validator(mode="after")
    def require_unique_batch_lines(self) -> "BatchIntakeInput":
        keys = [
            (line.medicine_id, line.batch_number.casefold())
            for line in self.batches
        ]
        if len(keys) != len(set(keys)):
            raise ValueError("A medicine and batch number may appear only once.")
        return self


@router.post("/scan-invoice")
async def scan_purchase_invoice(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    file: UploadFile = File(...),
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    del user, db
    require_feature("compliance_workflows")
    if file.content_type not in _ALLOWED_INVOICE_MEDIA_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Use a JPEG, PNG, or WebP supplier invoice image.",
        )
    image_bytes = await file.read(_MAX_INVOICE_IMAGE_BYTES + 1)
    if len(image_bytes) > _MAX_INVOICE_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Supplier invoice images may not exceed 8 MB.")
    ocr_text = extract_supplier_invoice_text(image_bytes)
    return {
        "provider": "local_tesseract",
        "ocr_text": ocr_text,
        "batch_candidates": parse_supplier_invoice_text(ocr_text),
        "image_stored": False,
        "text_stored": False,
        "inventory_changed": False,
        "requires_owner_review": True,
        "next_step": "Correct and confirm batch details with POST /api/store/purchases/import-batches.",
        "disclaimer": (
            "OCR output is unverified and is not an authoritative invoice or stock record. "
            "No inventory is changed until the owner submits corrected batch details."
        ),
    }


@router.post("/import-batches", status_code=201)
def import_reviewed_batches(
    body: BatchIntakeInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("compliance_workflows")
    if not body.confirm_import:
        raise HTTPException(
            status_code=422,
            detail="Confirm owner review of every batch before importing inventory.",
        )

    today = datetime.now(_INDIA_TZ).date()
    if any(line.expiry_date <= today for line in body.batches):
        raise HTTPException(status_code=422, detail="Expired batches cannot be imported as sellable stock.")

    medicine_ids = sorted({line.medicine_id for line in body.batches})
    try:
        medicines = db.scalars(
            select(Medicine)
            .where(
                Medicine.owner_id == user.uid,
                Medicine.id.in_(medicine_ids),
            )
            .order_by(Medicine.id)
            .with_for_update()
        ).all()
        medicines_by_id = {medicine.id: medicine for medicine in medicines}
        if set(medicines_by_id) != set(medicine_ids):
            raise HTTPException(
                status_code=404,
                detail="One or more medicines are not available in this store.",
            )

        existing_batches = db.scalars(
            select(MedicineBatch)
            .where(
                MedicineBatch.store_id == user.uid,
                MedicineBatch.medicine_id.in_(medicine_ids),
            )
            .order_by(
                MedicineBatch.medicine_id,
                MedicineBatch.expiry_date,
                MedicineBatch.batch_number,
            )
            .with_for_update()
        ).all()
        existing_batch_keys = {
            (batch.medicine_id, batch.batch_number.casefold())
            for batch in existing_batches
        }
        pack_sizes: dict[int, set[int]] = {}
        for batch in existing_batches:
            pack_sizes.setdefault(batch.medicine_id, set()).add(batch.units_per_strip)
        for line in body.batches:
            pack_sizes.setdefault(line.medicine_id, set()).add(line.units_per_strip)
            if len(pack_sizes[line.medicine_id]) > 1:
                raise HTTPException(
                    status_code=409,
                    detail="Batch pack sizes disagree; reconcile inventory before importing.",
                )

        result_rows: list[dict[str, object]] = []
        invoice_reference = body.invoice_reference or f"INV-{uuid4().hex[:32]}"
        for line in body.batches:
            batch_number = line.batch_number
            if (line.medicine_id, batch_number.casefold()) in existing_batch_keys:
                raise HTTPException(
                    status_code=409,
                    detail=f"Batch {batch_number} is already recorded for this medicine.",
                )

            expiry_date = line.expiry_date
            units = (
                line.quantity * line.units_per_strip
                if line.quantity_unit == "strip"
                else line.quantity
            )
            if units > 2_147_483_647:
                raise HTTPException(status_code=422, detail="Batch quantity exceeds supported inventory limits.")
            unit_cost = (
                line.purchase_rate_per_strip / line.units_per_strip
            ).quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
            purchase_unit_price = (
                line.purchase_rate_per_strip
                if line.quantity_unit == "strip"
                else unit_cost
            )
            amount = (purchase_unit_price * line.quantity).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP,
            )
            medicine = medicines_by_id[line.medicine_id]
            db.add(
                MedicineBatch(
                    store_id=user.uid,
                    medicine_id=medicine.id,
                    batch_number=batch_number,
                    expiry_date=expiry_date,
                    mrp=line.mrp_per_strip,
                    purchase_rate=line.purchase_rate_per_strip,
                    gst_slab=line.gst_slab,
                    hsn_code=line.hsn_code,
                    units_per_strip=line.units_per_strip,
                    total_loose_units=units,
                    is_recalled=False,
                )
            )
            db.add(
                Purchase(
                    owner_id=user.uid,
                    reference=invoice_reference,
                    medicine_id=medicine.id,
                    medicine_name=medicine.name,
                    company=medicine.company,
                    quantity=line.quantity,
                    quantity_unit=line.quantity_unit,
                    unit_price=purchase_unit_price,
                    amount=amount,
                    batch_number=batch_number,
                    batch_expiry_date=expiry_date,
                )
            )
            result_rows.append(
                {
                    "medicine_id": medicine.id,
                    "medicine_name": medicine.name,
                    "batch_number": batch_number,
                    "expiry_date": expiry_date.isoformat(),
                    "loose_units_added": units,
                    "mrp_per_strip": format_money(line.mrp_per_strip),
                    "purchase_rate_per_strip": format_money(line.purchase_rate_per_strip),
                    "gst_slab": format(line.gst_slab, ".2f"),
                    "purchase_amount": format_money(amount),
                }
            )
        db.commit()
        return {
            "invoice_reference": invoice_reference,
            "batches_imported": result_rows,
            "inventory_changed": True,
            "confirmation_recorded": True,
            "disclaimer": "Owner-entered invoice and batch fields are not independently verified.",
        }
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="A batch was concurrently added; refresh inventory and review the invoice.",
        ) from error
    except SQLAlchemyError as error:
        db.rollback()
        logger.exception("Batch purchase import failed for store %s.", user.uid)
        raise HTTPException(
            status_code=503,
            detail="Batch import could not be completed; inventory was not confirmed.",
        ) from error
