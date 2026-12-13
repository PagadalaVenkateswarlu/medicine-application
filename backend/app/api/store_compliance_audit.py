from __future__ import annotations

from datetime import date, datetime
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db
from app.feature_flags import require_feature
from app.medicine_safety import normalize_expiry_date

router = APIRouter(prefix="/api/store/compliance", tags=["store compliance"])
_INDIA_TZ = ZoneInfo("Asia/Kolkata")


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
