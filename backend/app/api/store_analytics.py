from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db

router = APIRouter(prefix="/api/store/analytics", tags=["store analytics"])
_FORECAST_DAYS = 7
_STOCKOUT_WINDOW_DAYS = 5
_SYNTHETIC_DAILY_BASELINE = 1.0


def build_demand_forecast(
    medicines: list[dict[str, Any]],
    units_sold: dict[int, int],
    history_days: int,
) -> list[dict[str, object]]:
    divisor = max(1, min(_FORECAST_DAYS, history_days))
    short_history = history_days < _FORECAST_DAYS
    forecasts: list[dict[str, object]] = []
    for medicine in medicines:
        medicine_id = int(medicine["id"])
        available_stock = max(0, int(medicine["stock"]) - int(medicine["reserved_qty"]))
        units = max(0, units_sold.get(medicine_id, 0))
        daily_burn_rate = units / divisor
        used_synthetic_baseline = short_history and units == 0
        if used_synthetic_baseline:
            daily_burn_rate = _SYNTHETIC_DAILY_BASELINE
        if daily_burn_rate <= 0:
            continue
        days_until_stockout = available_stock / daily_burn_rate
        if days_until_stockout > _STOCKOUT_WINDOW_DAYS:
            continue
        suggested_reorder_qty = max(
            1,
            math.ceil(daily_burn_rate * _FORECAST_DAYS - available_stock),
        )
        forecasts.append(
            {
                "sku_id": medicine_id,
                "medicine_name": str(medicine["name"]),
                "current_stock": available_stock,
                "daily_burn_rate": round(daily_burn_rate, 2),
                "days_until_stockout": round(days_until_stockout, 1),
                "suggested_reorder_qty": suggested_reorder_qty,
                "synthetic_baseline": used_synthetic_baseline,
            }
        )
    return sorted(
        forecasts,
        key=lambda item: (
            float(item["days_until_stockout"]),
            str(item["medicine_name"]).casefold(),
        ),
    )


@router.get("/demand-forecast")
def get_demand_forecast(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    store = db.execute(
        text("SELECT created_at FROM stores WHERE id = :owner_id"),
        {"owner_id": user.uid},
    ).first()
    if store is None:
        return {
            "history_days": 0,
            "synthetic_baseline": False,
            "forecasts": [],
            "disclaimer": "No store record is available for this forecast.",
        }

    created_at = store.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    elapsed_days = max(0, (now - created_at).days)
    history_days = min(_FORECAST_DAYS, elapsed_days)
    observation_start = now - timedelta(days=max(1, history_days))
    medicines = db.execute(
        text(
            """
            SELECT id, name, stock, reserved_qty
            FROM medicines
            WHERE owner_id = :owner_id
            ORDER BY id
            """
        ),
        {"owner_id": user.uid},
    ).mappings().all()
    if not medicines:
        return {
            "history_days": history_days,
            "synthetic_baseline": history_days < _FORECAST_DAYS,
            "forecasts": [],
            "disclaimer": "No medicines are recorded for this store.",
        }

    units_sold: dict[int, int] = {}
    sales_rows = db.execute(
        text(
            """
            SELECT medicine_id, SUM(quantity) AS units
            FROM sales
            WHERE owner_id = :owner_id
              AND created_at >= :observation_start
              AND medicine_id IS NOT NULL
            GROUP BY medicine_id
            """
        ),
        {"owner_id": user.uid, "observation_start": observation_start},
    ).mappings().all()
    for row in sales_rows:
        units_sold[int(row["medicine_id"])] = int(row["units"] or 0)

    order_rows = db.execute(
        text(
            """
            SELECT items
            FROM online_orders
            WHERE owner_id = :owner_id
              AND created_at >= :observation_start
              AND status IN ('confirmed', 'completed')
            """
        ),
        {"owner_id": user.uid, "observation_start": observation_start},
    ).mappings().all()
    for order in order_rows:
        items = order["items"]
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            raw_id = item.get("drug_id", item.get("medicine_id"))
            raw_quantity = item.get("quantity")
            try:
                medicine_id = int(raw_id)
                quantity = int(raw_quantity)
            except (TypeError, ValueError):
                continue
            if medicine_id > 0 and quantity > 0:
                units_sold[medicine_id] = units_sold.get(medicine_id, 0) + quantity

    forecasts = build_demand_forecast(medicines, units_sold, history_days)
    uses_synthetic_baseline = history_days < _FORECAST_DAYS and any(
        int(medicine["id"]) not in units_sold or units_sold[int(medicine["id"])] <= 0
        for medicine in medicines
    )
    return {
        "history_days": history_days,
        "synthetic_baseline": uses_synthetic_baseline,
        "forecasts": forecasts,
        "disclaimer": (
            "Forecasts use a clearly synthetic one-unit-per-day baseline for SKUs without recorded demand "
            "when the store has less than seven days of history. They are operational estimates, not purchase orders."
            if uses_synthetic_baseline
            else "Forecasts use recorded sales and confirmed or completed online-order quantities; they are not purchase orders."
        ),
    }
