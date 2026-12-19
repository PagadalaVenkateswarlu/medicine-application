from __future__ import annotations

import shutil
import subprocess
import re
from io import BytesIO
from datetime import date, datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db
from app.feature_flags import require_feature
from app.medicine_safety import normalize_expiry_date
from app.models import AuditEvent, WorkspaceCollection

router = APIRouter(prefix="/api/store/compliance", tags=["store compliance"])
_INDIA_TZ = ZoneInfo("Asia/Kolkata")
_MAX_INVOICE_IMAGE_BYTES = 8 * 1024 * 1024
_ALLOWED_INVOICE_MEDIA_TYPES = {"image/jpeg", "image/png", "image/webp"}


class StoreReceiptSettingsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    form20_license_number: str | None = Field(default=None, max_length=80)
    form21_license_number: str | None = Field(default=None, max_length=80)
    gstin: str | None = Field(default=None, max_length=15)
    upi_vpa: str | None = Field(default=None, max_length=128)
    confirm_self_reported: bool

    @field_validator("form20_license_number", "form21_license_number")
    @classmethod
    def normalize_license_number(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else None
        return normalized or None

    @field_validator("gstin")
    @classmethod
    def normalize_gstin(cls, value: str | None) -> str | None:
        normalized = value.strip().upper() if value else None
        if normalized and not re.fullmatch(
            r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]",
            normalized,
        ):
            raise ValueError("Enter a GSTIN in the expected 15-character format.")
        return normalized or None

    @field_validator("upi_vpa")
    @classmethod
    def normalize_upi_vpa(cls, value: str | None) -> str | None:
        normalized = value.strip() if value else None
        if normalized and not re.fullmatch(
            r"[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,63}",
            normalized,
        ):
            raise ValueError("Enter a UPI ID in the expected name@bank format.")
        return normalized or None


def extract_supplier_invoice_text(image_bytes: bytes) -> str:
    try:
        with Image.open(BytesIO(image_bytes)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP invoice image.")
            if image.width > 4096 or image.height > 4096 or image.width * image.height > 16_000_000:
                raise HTTPException(status_code=413, detail="Invoice image dimensions are too large.")
            image.load()
            normalized = BytesIO()
            image.convert("RGB").save(normalized, format="PNG")
            ocr_image = normalized.getvalue()
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=422, detail="The supplier invoice image could not be decoded.") from error

    tesseract = shutil.which("tesseract")
    if not tesseract:
        raise HTTPException(
            status_code=503,
            detail="Local invoice OCR is unavailable. Install Tesseract on the API host or enter invoice details manually.",
        )
    try:
        result = subprocess.run(
            [tesseract, "stdin", "stdout", "-l", "eng", "--psm", "6"],
            input=ocr_image,
            capture_output=True,
            check=False,
            timeout=30,
        )
    except subprocess.TimeoutExpired as error:
        raise HTTPException(status_code=504, detail="Local invoice OCR timed out; enter details manually.") from error
    if result.returncode != 0:
        raise HTTPException(status_code=422, detail="Local invoice OCR could not read this image; enter details manually.")
    try:
        extracted_text = result.stdout.decode("utf-8").strip()[:10000]
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=422, detail="Local invoice OCR returned invalid text.") from error
    if not extracted_text:
        raise HTTPException(status_code=422, detail="No readable invoice text was found; enter details manually.")
    return extracted_text


@router.get("/receipt-settings")
def get_store_receipt_settings(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("compliance_workflows")
    collection = db.get(WorkspaceCollection, (user.uid, "store_receipt"))
    settings = collection.payload[0] if collection and collection.payload else {}
    return {
        "form20_license_number": settings.get("form20_license_number"),
        "form21_license_number": settings.get("form21_license_number"),
        "gstin": settings.get("gstin"),
        "upi_vpa": settings.get("upi_vpa"),
        "self_reported": True,
        "independently_verified": False,
    }


@router.put("/receipt-settings")
def save_store_receipt_settings(
    body: StoreReceiptSettingsInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("compliance_workflows")
    if not body.confirm_self_reported:
        raise HTTPException(
            status_code=422,
            detail="Confirm that these store identifiers are self-reported before saving.",
        )
    settings = {
        "form20_license_number": body.form20_license_number,
        "form21_license_number": body.form21_license_number,
        "gstin": body.gstin,
        "upi_vpa": body.upi_vpa,
    }
    collection = db.get(WorkspaceCollection, (user.uid, "store_receipt"))
    if collection is None:
        db.add(
            WorkspaceCollection(
                owner_id=user.uid,
                collection="store_receipt",
                payload=[settings],
            )
        )
    else:
        collection.payload = [settings]
    db.add(
        AuditEvent(
            owner_id=user.uid,
            actor_id=user.uid,
            subject_uid=user.uid,
            event_type="store.receipt_settings_updated",
            collection="store_receipt",
            record_count=1,
            verification_method="identity_platform",
        )
    )
    db.commit()
    return {
        **settings,
        "self_reported": True,
        "independently_verified": False,
    }


@router.post("/supplier-invoice-ocr")
async def scan_supplier_invoice(
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_owner),
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    require_feature("compliance_workflows")
    if file.content_type not in _ALLOWED_INVOICE_MEDIA_TYPES:
        raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP supplier invoice image.")
    image_bytes = await file.read(_MAX_INVOICE_IMAGE_BYTES + 1)
    if len(image_bytes) > _MAX_INVOICE_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Supplier invoice images may not exceed 8 MB.")
    extracted_text = extract_supplier_invoice_text(image_bytes)
    db.add(
        AuditEvent(
            owner_id=user.uid,
            actor_id=user.uid,
            subject_uid=user.uid,
            event_type="store.supplier_invoice_ocr_requested",
            collection="supplier_invoice",
            record_count=1,
            verification_method="identity_platform",
        )
    )
    db.commit()
    return {
        "text": extracted_text,
        "provider": "local_tesseract",
        "image_stored": False,
        "text_stored": False,
        "requires_manual_confirmation": True,
    }


def _is_schedule_h1(item: dict[str, Any]) -> bool:
    return (
        item.get("is_schedule_h1") is True
        or str(item.get("schedule") or "").strip().upper() == "H1"
        or str(item.get("schedule_class") or "").strip().upper() == "H1"
    )


def build_h1_register_rows(orders: list[dict[str, Any]]) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for order in orders:
        items = order.get("items")
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict) or not _is_schedule_h1(item):
                continue
            name = str(item.get("name") or item.get("medicine_name") or "").strip()
            dispensing_date = item.get("dispensing_date") or item.get("dispensed_at")
            patient_reference = f"H1-ORDER-{order['id']}"
            row: dict[str, object] = {
                "dispensing_date": dispensing_date,
                "patient_reference": patient_reference,
                "prescriber_name": item.get("prescriber_name"),
                "prescriber_registration_number": item.get(
                    "prescriber_registration_number"
                ),
                "medicine_name": name or None,
                "batch_number": item.get("batch_number"),
                "dispensed_quantity": item.get(
                    "dispensed_quantity", item.get("quantity")
                ),
                "source_order_status": order.get("status"),
            }
            required_fields = (
                "dispensing_date",
                "prescriber_name",
                "prescriber_registration_number",
                "medicine_name",
                "batch_number",
                "dispensed_quantity",
            )
            missing = [
                field
                for field in required_fields
                if row.get(field) is None or row.get(field) == ""
            ]
            row["missing_fields"] = missing
            row["record_status"] = (
                "INCOMPLETE_SOURCE_DATA" if missing else "REQUIRES_PHARMACIST_VERIFICATION"
            )
            rows.append(row)
    return rows


@router.get("/h1-register")
def get_h1_register(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    del user
    require_feature("compliance_workflows")
    orders = db.execute(
        text(
            """
            SELECT id, items, status
            FROM online_orders
            WHERE owner_id = current_setting('app.user_id', true)
              AND status IN ('confirmed', 'completed')
            ORDER BY updated_at DESC
            LIMIT 500
            """
        )
    ).mappings().all()
    rows = build_h1_register_rows([dict(row) for row in orders])
    incomplete = any(row["record_status"] == "INCOMPLETE_SOURCE_DATA" for row in rows)
    return {
        "records": rows,
        "export_status": (
            "INCOMPLETE_SOURCE_DATA"
            if incomplete
            else "REQUIRES_PHARMACIST_VERIFICATION"
        ),
        "disclaimer": (
            "This is a draft from explicitly H1-tagged order items, not a statutory dispensing register. "
            "The application currently lacks a verified dispensing event and trusted prescriber/batch fields; "
            "complete and verify source records before any regulatory use."
        ),
    }


def build_near_expiry_actions(
    medicines: list[dict[str, Any]], today: date
) -> list[dict[str, object]]:
    actions: list[dict[str, object]] = []
    for medicine in medicines:
        batch_expiry = medicine.get("batch_expiry_date")
        expiry_value = batch_expiry if batch_expiry is not None else medicine.get("expiry")
        if hasattr(expiry_value, "isoformat"):
            expiry_value = expiry_value.isoformat()
        if not isinstance(expiry_value, str) or not expiry_value.strip():
            continue
        try:
            expiry_date = date.fromisoformat(normalize_expiry_date(expiry_value))
        except ValueError:
            continue
        days_until_expiry = (expiry_date - today).days
        available = max(
            0,
            int(medicine.get("stock") or 0) - int(medicine.get("reserved_qty") or 0),
        )
        if available <= 0 or days_until_expiry > 180:
            continue
        recommended_actions = []
        if days_until_expiry <= 90:
            recommended_actions.append("EXPIRING_SOON_RETURN_TO_DISTRIBUTOR")
        recommended_actions.append("DO_NOT_DISPATCH_ONLINE")
        actions.append(
            {
                "sku_id": medicine["id"],
                "medicine_name": medicine["name"],
                "batch_number": medicine.get("batch_number"),
                "expiry_date": expiry_date.isoformat(),
                "days_until_expiry": days_until_expiry,
                "available_quantity": available,
                "actions": recommended_actions,
                "batch_tracking_available": (
                    medicine.get("batch_number") is not None
                    and medicine.get("batch_expiry_date") is not None
                ),
            }
        )
    return sorted(actions, key=lambda item: int(item["days_until_expiry"]))


@router.get("/near-expiry-actions")
def get_near_expiry_actions(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    del user
    require_feature("compliance_workflows")
    rows = db.execute(
        text(
            """
            SELECT id, name, expiry, batch_number, batch_expiry_date,
                   stock, reserved_qty
            FROM medicines
            WHERE owner_id = current_setting('app.user_id', true)
              AND (batch_expiry_date IS NOT NULL OR expiry IS NOT NULL)
            ORDER BY batch_expiry_date NULLS LAST, expiry NULLS LAST
            LIMIT 1000
            """
        )
    ).mappings().all()
    items = build_near_expiry_actions(
        [dict(row) for row in rows], datetime.now(_INDIA_TZ).date()
    )
    return {
        "items": items,
        "source_limitation": (
            "Exact batch expiry is used when batch_number and batch_expiry_date "
            "are recorded. Legacy SKU expiry remains a fallback and is labeled "
            "SKU-level until exact batch metadata is supplied."
        ),
        "disclaimer": "Review applicable pharmacy rules and distributor terms; these are operational flags, not legal advice.",
    }
