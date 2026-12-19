from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db
from app.models import Medicine, MedicineBatch, Sale
from app.services.pos_checkout import format_money

router = APIRouter(prefix="/api/store", tags=["store owner reports"])
_INDIA_TZ = ZoneInfo("Asia/Kolkata")
_GST_SLABS = (Decimal("0"), Decimal("5"), Decimal("12"), Decimal("18"))
_CENT = Decimal("0.01")


def build_capital_lock_rows(
    batch_rows: list[dict[str, Any]],
    units_sold: dict[int, int],
    *,
    today: date,
    observation_days: int = 30,
) -> list[dict[str, object]]:
    grouped: dict[int, dict[str, Any]] = {}
    cutoff = today + timedelta(days=30)
    for batch in batch_rows:
        medicine_id = int(batch["medicine_id"])
        row = grouped.setdefault(
            medicine_id,
            {
                "medicine_id": medicine_id,
                "medicine_name": str(batch["medicine_name"]),
                "available_units": 0,
                "blocked_units": 0,
                "available_value": Decimal("0.00"),
                "blocked_value": Decimal("0.00"),
            },
        )
        units = max(0, int(batch["total_loose_units"]))
        units_per_strip = int(batch["units_per_strip"])
        unit_cost = Decimal(batch["purchase_rate"]) / units_per_strip
        value = (unit_cost * units).quantize(_CENT)
        blocked = bool(batch["is_recalled"]) or batch["expiry_date"] <= cutoff
        if blocked:
            row["blocked_units"] += units
            row["blocked_value"] += value
        else:
            row["available_units"] += units
            row["available_value"] += value

    results: list[dict[str, object]] = []
    for medicine_id, row in grouped.items():
        sold = max(0, int(units_sold.get(medicine_id, 0)))
        daily_rate = sold / max(1, observation_days)
        available_units = int(row["available_units"])
        days_of_stock = available_units / daily_rate if daily_rate > 0 else None
        if days_of_stock is None:
            classification = "unclassified"
        elif days_of_stock < 15:
            classification = "fast"
        elif days_of_stock <= 60:
            classification = "slow"
        else:
            classification = "dead"
        results.append(
            {
                **row,
                "available_value": format_money(row["available_value"]),
                "blocked_value": format_money(row["blocked_value"]),
                "recorded_units_sold": sold,
                "daily_velocity": round(daily_rate, 3),
                "days_of_stock": round(days_of_stock, 1) if days_of_stock is not None else None,
                "classification": classification,
            }
        )
    order = {"fast": 0, "slow": 1, "dead": 2, "unclassified": 3}
    return sorted(
        results,
        key=lambda row: (
            order[str(row["classification"])],
            str(row["medicine_name"]).casefold(),
        ),
    )


def build_smart_po_rows(
    inventory_rows: list[dict[str, object]],
    *,
    target_days: int = 14,
) -> list[dict[str, object]]:
    suggestions: list[dict[str, object]] = []
    for row in inventory_rows:
        sold = int(row["recorded_units_sold"])
        if sold <= 0:
            continue
        target_units = (sold * target_days + 29) // 30
        reorder_units = max(0, target_units - int(row["available_units"]))
        if reorder_units <= 0:
            continue
        suggestions.append(
            {
                "medicine_id": row["medicine_id"],
                "medicine_name": row["medicine_name"],
                "current_eligible_loose_units": row["available_units"],
                "recorded_units_sold_30d": sold,
                "target_days": target_days,
                "draft_quantity_loose_units": reorder_units,
                "requires_owner_review": True,
            }
        )
    return suggestions


def _batch_rows(db: Session, store_id: str) -> list[dict[str, Any]]:
    rows = db.execute(
        select(
            Medicine.id.label("medicine_id"),
            Medicine.name.label("medicine_name"),
            MedicineBatch.total_loose_units,
            MedicineBatch.units_per_strip,
            MedicineBatch.purchase_rate,
            MedicineBatch.expiry_date,
            MedicineBatch.is_recalled,
        )
        .join(
            MedicineBatch,
            (MedicineBatch.medicine_id == Medicine.id)
            & (MedicineBatch.store_id == Medicine.owner_id),
        )
        .where(
            Medicine.owner_id == store_id,
            MedicineBatch.store_id == store_id,
        )
        .order_by(Medicine.id, MedicineBatch.expiry_date, MedicineBatch.batch_number)
    ).mappings().all()
    return [dict(row) for row in rows]


def _recent_batch_sales(
    db: Session,
    store_id: str,
    *,
    start: datetime,
) -> dict[int, int]:
    rows = db.execute(
        select(Sale.medicine_id, func.sum(Sale.quantity).label("units_sold"))
        .where(
            Sale.owner_id == store_id,
            Sale.batch_id.is_not(None),
            Sale.created_at >= start,
            Sale.medicine_id.is_not(None),
        )
        .group_by(Sale.medicine_id)
    ).all()
    return {
        int(medicine_id): int(units_sold or 0)
        for medicine_id, units_sold in rows
        if medicine_id is not None
    }


def _inventory_report(db: Session, store_id: str) -> list[dict[str, object]]:
    now = datetime.now(_INDIA_TZ)
    sold = _recent_batch_sales(
        db,
        store_id,
        start=now - timedelta(days=30),
    )
    return build_capital_lock_rows(
        _batch_rows(db, store_id),
        sold,
        today=now.date(),
        observation_days=30,
    )


@router.get("/analytics/capital-lock")
def get_capital_lock(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    rows = _inventory_report(db, user.uid)
    dead_rows = [row for row in rows if row["classification"] == "dead"]
    total_available = sum(int(row["available_units"]) for row in rows)
    total_blocked = sum(int(row["blocked_units"]) for row in rows)
    dead_stock_value = sum(
        Decimal(str(row["available_value"]))
        for row in dead_rows
    )
    available_value = sum(
        (Decimal(str(row["available_value"])) for row in rows),
        Decimal("0.00"),
    )
    blocked_value = sum(
        (Decimal(str(row["blocked_value"])) for row in rows),
        Decimal("0.00"),
    )
    return {
        "observation_days": 30,
        "inventory": rows,
        "summary": {
            "available_loose_units": total_available,
            "blocked_loose_units": total_blocked,
            "estimated_available_value_inr": format_money(available_value),
            "estimated_blocked_value_inr": format_money(blocked_value),
            "dead_stock_estimated_value_inr": format_money(dead_stock_value),
            "classification_counts": {
                name: sum(row["classification"] == name for row in rows)
                for name in ("fast", "slow", "dead", "unclassified")
            },
        },
        "disclaimer": (
            "Velocity uses batch-linked POS units recorded in the last 30 days. "
            "Value is estimated from purchase rate per strip; blocked stock includes "
            "recalled batches and stock expiring within 30 days. Unobserved sales are "
            "not treated as zero-demand proof."
        ),
    }


@router.get("/procurement/smart-po")
def get_smart_purchase_order_draft(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    inventory = _inventory_report(db, user.uid)
    return {
        "draft_only": True,
        "provider_order_sent": False,
        "target_days": 14,
        "suggestions": build_smart_po_rows(inventory),
        "disclaimer": (
            "Suggestions use recorded batch-linked POS movement only. Review quantities, "
            "expiry, licensing, supplier authorization, availability, and price before "
            "creating any purchase order; no distributor is contacted."
        ),
    }


def _month_bounds(period: str | None) -> tuple[str, datetime, datetime]:
    if period is None:
        current = datetime.now(_INDIA_TZ).date()
        year, month = current.year, current.month
    else:
        try:
            year_text, month_text = period.split("-", 1)
            year, month = int(year_text), int(month_text)
            date(year, month, 1)
        except (ValueError, TypeError) as error:
            raise HTTPException(
                status_code=422,
                detail="period must be a valid YYYY-MM month.",
            ) from error
    start_date = date(year, month, 1)
    if month == 12:
        next_month = date(year + 1, 1, 1)
    else:
        next_month = date(year, month + 1, 1)
    start = datetime.combine(start_date, time.min, tzinfo=_INDIA_TZ)
    end = datetime.combine(next_month, time.min, tzinfo=_INDIA_TZ)
    return start_date.strftime("%Y-%m"), start, end


@router.get("/compliance/gst-summary")
def get_monthly_gst_summary(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
    period: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
) -> dict[str, object]:
    period_label, start, end = _month_bounds(period)
    grouped = db.execute(
        select(
            Sale.gst_slab,
            func.count(Sale.id).label("sales_count"),
            func.sum(Sale.amount).label("gross_amount"),
            func.sum(Sale.taxable_amount).label("taxable_amount"),
            func.sum(Sale.cgst_amount).label("cgst_amount"),
            func.sum(Sale.sgst_amount).label("sgst_amount"),
            func.count(Sale.taxable_amount).label("taxable_count"),
            func.count(Sale.cgst_amount).label("cgst_count"),
            func.count(Sale.sgst_amount).label("sgst_count"),
        )
        .where(
            Sale.owner_id == user.uid,
            Sale.created_at >= start.astimezone(timezone.utc),
            Sale.created_at < end.astimezone(timezone.utc),
        )
        .group_by(Sale.gst_slab)
    ).mappings().all()

    by_slab: dict[str, dict[str, object]] = {
        format(slab, ".2f"): {
            "gst_slab": format(slab, ".2f"),
            "sales_count": 0,
            "gross_amount": Decimal("0.00"),
            "taxable_amount": Decimal("0.00"),
            "cgst": Decimal("0.00"),
            "sgst": Decimal("0.00"),
            "breakdown_complete": True,
        }
        for slab in _GST_SLABS
    }
    by_slab["unclassified"] = {
        "gst_slab": None,
        "sales_count": 0,
        "gross_amount": Decimal("0.00"),
        "taxable_amount": Decimal("0.00"),
        "cgst": Decimal("0.00"),
        "sgst": Decimal("0.00"),
        "breakdown_complete": False,
    }
    for row in grouped:
        slab = row["gst_slab"]
        key = format(slab, ".2f") if slab is not None else "unclassified"
        bucket = by_slab.get(key)
        if bucket is None:
            key = "unclassified"
            bucket = by_slab[key]
        count = int(row["sales_count"] or 0)
        complete = (
            int(row["taxable_count"] or 0) == count
            and int(row["cgst_count"] or 0) == count
            and int(row["sgst_count"] or 0) == count
        )
        bucket["sales_count"] = int(bucket["sales_count"]) + count
        for field, column in (
            ("gross_amount", "gross_amount"),
            ("taxable_amount", "taxable_amount"),
            ("cgst", "cgst_amount"),
            ("sgst", "sgst_amount"),
        ):
            bucket[field] = Decimal(str(bucket[field])) + Decimal(str(row[column] or 0))
        bucket["breakdown_complete"] = bool(bucket["breakdown_complete"]) and complete

    entries = [
        {
            **bucket,
            "gross_amount": format_money(Decimal(str(bucket["gross_amount"]))),
            "taxable_amount": format_money(Decimal(str(bucket["taxable_amount"]))),
            "cgst": format_money(Decimal(str(bucket["cgst"]))),
            "sgst": format_money(Decimal(str(bucket["sgst"]))),
        }
        for bucket in by_slab.values()
        if int(bucket["sales_count"]) > 0 or bucket["gst_slab"] is not None
    ]
    total_sales = sum(int(entry["sales_count"]) for entry in entries)
    total_gross = sum(
        (Decimal(str(entry["gross_amount"])) for entry in entries),
        Decimal("0.00"),
    )
    total_taxable = sum(
        (Decimal(str(entry["taxable_amount"])) for entry in entries),
        Decimal("0.00"),
    )
    total_cgst = sum(
        (Decimal(str(entry["cgst"])) for entry in entries),
        Decimal("0.00"),
    )
    total_sgst = sum(
        (Decimal(str(entry["sgst"])) for entry in entries),
        Decimal("0.00"),
    )
    return {
        "period": period_label,
        "currency": "INR",
        "slabs": entries,
        "totals": {
            "sales_count": total_sales,
            "gross_amount": format_money(total_gross),
            "taxable_amount": format_money(total_taxable),
            "cgst": format_money(total_cgst),
            "sgst": format_money(total_sgst),
        },
        "draft_summary": True,
        "tax_breakdown_complete": total_sales > 0 and all(
            bool(entry["breakdown_complete"]) for entry in entries
        ),
        "disclaimer": (
            "This is a management summary of recorded POS values, not a GSTR-1 return or "
            "tax invoice. Legacy sales without stored tax components remain incomplete; "
            "verify place of supply, classification, taxable value, and filings with a "
            "qualified tax professional."
        ),
    }
