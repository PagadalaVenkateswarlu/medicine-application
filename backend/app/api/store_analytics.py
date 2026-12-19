from __future__ import annotations

import math
import os
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_owner
from app.database import get_tenant_db

router = APIRouter(prefix="/api/store/analytics", tags=["store analytics"])
_FORECAST_DAYS = 7
_STOCKOUT_WINDOW_DAYS = 5
_SYNTHETIC_DAILY_BASELINE = 1.0
_TOPIC_TERMS = {
    "fever": (
        "fever", "malaria", "dengue", "chikungunya", "mosquito",
        "జ్వరం", "మలేరియా", "డెంగ్యూ", "बुखार", "मलेरिया", "डेंगू",
        "காய்ச்சல்", "மலேரியா", "ডেঙ্গু", "ताप",
    ),
    "respiratory": (
        "cough", "cold", "flu", "respiratory", "breathing",
        "దగ్గు", "జలుబు", "खांसी", "सर्दी", "खोकला",
        "இருமல்", "சளி", "কাশি",
    ),
    "gastrointestinal": (
        "diarrhea", "diarrhoea", "stomach", "vomiting", "gastro",
        "విరేచనాలు", "కడుపు", "दस्त", "उल्टी", "जुलाब",
        "வயிற்றுப்போக்கு", "வாந்தி", "ডায়রিয়া",
    ),
}
_TOPIC_LABELS = {
    "fever": "Vector-borne / monsoon-fever search interest",
    "respiratory": "Respiratory / winter search interest",
    "gastrointestinal": "Gastrointestinal / summer search interest",
}


def _normalized_region(region: str) -> str:
    value = unicodedata.normalize("NFKC", region).casefold()
    return re.sub(r"\s+", " ", value).strip()[:120]


def _classify_search_topic(query: str) -> str | None:
    normalized = unicodedata.normalize("NFKC", query).casefold()
    matches = [
        topic
        for topic, terms in _TOPIC_TERMS.items()
        if any(term.casefold() in normalized for term in terms)
    ]
    return matches[0] if len(matches) == 1 else None


def record_public_search_topic(db: Session, region: str, query: str) -> None:
    """Persist only coarse daily topic counts; never store the query or a user identifier."""
    region_key = _normalized_region(region)
    topic = _classify_search_topic(query)
    if not topic or len(region_key) < 2:
        return
    db.execute(
        text("SELECT set_config('app.search_aggregate_write', 'true', true)")
    )
    db.execute(
        text(
            """
            INSERT INTO regional_search_topic_daily (
                region_key, topic, search_date, search_count
            )
            VALUES (:region_key, :topic, CURRENT_DATE, 1)
            ON CONFLICT (region_key, topic, search_date)
            DO UPDATE SET search_count = regional_search_topic_daily.search_count + 1
            """
        ),
        {"region_key": region_key, "topic": topic},
    )
    db.commit()


def build_outbreak_estimates(
    aggregate_rows: list[dict[str, Any]],
    current_month: int,
) -> list[dict[str, object]]:
    seasonal_weights = {
        "fever": 1.35 if current_month in {6, 7, 8, 9} else 1.0,
        "respiratory": 1.3 if current_month in {11, 12, 1, 2} else 1.0,
        "gastrointestinal": 1.2 if current_month in {3, 4, 5, 6} else 1.0,
    }
    estimates: list[dict[str, object]] = []
    for row in aggregate_rows:
        topic = str(row["topic"])
        if topic not in seasonal_weights:
            continue
        recent = max(0, int(row.get("recent_count") or 0))
        prior = max(0, int(row.get("prior_count") or 0))
        if recent < 5:
            continue
        recent_velocity = recent / 7
        prior_velocity = prior / 23
        velocity_ratio = recent_velocity / max(prior_velocity, 0.2)
        seasonal_weight = seasonal_weights[topic]
        adjusted_estimate = round(velocity_ratio * seasonal_weight, 2)
        if adjusted_estimate < 1.25:
            continue
        estimates.append(
            {
                "topic": topic,
                "label": _TOPIC_LABELS[topic],
                "recent_7d_searches": recent,
                "prior_23d_searches": prior,
                "seasonal_weight": seasonal_weight,
                "adjusted_velocity_estimate": adjusted_estimate,
                "alert_level": "review" if adjusted_estimate < 2 else "elevated_review",
                "action": "Review local safety-stock policy with an authorized wholesaler; no purchase quantity is calculated.",
                "is_outbreak_diagnosis": False,
            }
        )
    return sorted(
        estimates,
        key=lambda item: (-float(item["adjusted_velocity_estimate"]), str(item["topic"])),
    )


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


def build_inventory_velocity(
    medicines: list[dict[str, Any]],
    units_sold: dict[int, int],
    purchase_rates: dict[int, float],
    observation_days: int,
    store_age_days: int,
) -> list[dict[str, object]]:
    divisor = max(1, observation_days)
    inventory: list[dict[str, object]] = []
    for medicine in medicines:
        medicine_id = int(medicine["id"])
        available = max(0, int(medicine["available_stock"]))
        if available == 0:
            continue
        daily_rate = max(0, units_sold.get(medicine_id, 0)) / divisor
        days_of_stock = available / daily_rate if daily_rate > 0 else None
        if days_of_stock is None and store_age_days < 60:
            classification = "unclassified"
        elif days_of_stock is None or days_of_stock > 60:
            classification = "dead"
        elif days_of_stock < 15:
            classification = "fast"
        else:
            classification = "slow"
        unit_cost = purchase_rates.get(medicine_id)
        inventory.append(
            {
                "sku_id": medicine_id,
                "medicine_name": str(medicine["name"]),
                "available_stock": available,
                "units_sold_in_period": max(0, units_sold.get(medicine_id, 0)),
                "daily_burn_rate": round(daily_rate, 2),
                "days_of_stock": round(days_of_stock, 1) if days_of_stock is not None else None,
                "classification": classification,
                "last_recorded_purchase_rate": unit_cost,
                "estimated_stock_cost": round(available * unit_cost, 2) if unit_cost is not None else None,
            }
        )
    return sorted(
        inventory,
        key=lambda item: (
            {"fast": 0, "slow": 1, "dead": 2, "unclassified": 3}[str(item["classification"])],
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
    refill_rows = db.execute(
        text(
            """
            SELECT oi.medicine_id,
                   COUNT(*) AS refill_profiles
            FROM order_items oi
            JOIN online_orders oo ON oo.id = oi.order_id
            WHERE oo.owner_id = :owner_id
              AND oi.estimated_depletion_date IS NOT NULL
              AND oi.estimated_depletion_date <= CURRENT_DATE + INTERVAL '14 days'
            GROUP BY oi.medicine_id
            """
        ),
        {"owner_id": user.uid},
    ).mappings().all()
    depletion_demand = [
        {
            "medicine_id": int(row["medicine_id"]),
            "anonymized_refill_profiles": int(row["refill_profiles"]),
        }
        for row in refill_rows
        if row["medicine_id"] is not None
    ]
    uses_synthetic_baseline = history_days < _FORECAST_DAYS and any(
        int(medicine["id"]) not in units_sold or units_sold[int(medicine["id"])] <= 0
        for medicine in medicines
    )
    return {
        "history_days": history_days,
        "synthetic_baseline": uses_synthetic_baseline,
        "forecasts": forecasts,
        "anonymized_refill_demand": depletion_demand,
        "disclaimer": (
            "Forecasts use a clearly synthetic one-unit-per-day baseline for SKUs without recorded demand "
            "when the store has less than seven days of history. They are operational estimates, not purchase orders."
            if uses_synthetic_baseline
            else "Forecasts use recorded sales and confirmed or completed online-order quantities; they are not purchase orders."
        ),
    }


@router.get("/inventory-velocity")
def get_inventory_velocity(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    store = db.execute(
        text("SELECT created_at FROM stores WHERE id = :owner_id"),
        {"owner_id": user.uid},
    ).first()
    if store is None:
        raise HTTPException(status_code=404, detail="Store profile was not found.")
    created_at = store.created_at
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    store_age_days = max(0, (now - created_at).days)
    observation_days = max(1, min(30, store_age_days))
    observation_start = now - timedelta(days=observation_days)

    medicines = db.execute(
        text(
            """
            SELECT id, name, GREATEST(stock - reserved_qty, 0) AS available_stock
            FROM medicines
            WHERE owner_id = :owner_id
            ORDER BY id
            """
        ),
        {"owner_id": user.uid},
    ).mappings().all()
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
    purchase_rows = db.execute(
        text(
            """
            SELECT DISTINCT ON (medicine_id) medicine_id, unit_price
            FROM purchases
            WHERE owner_id = :owner_id
              AND medicine_id IS NOT NULL
            ORDER BY medicine_id, created_at DESC, id DESC
            """
        ),
        {"owner_id": user.uid},
    ).mappings().all()
    units_sold = {int(row["medicine_id"]): int(row["units"] or 0) for row in sales_rows}
    purchase_rates = {
        int(row["medicine_id"]): float(row["unit_price"])
        for row in purchase_rows
        if row["unit_price"] is not None
    }
    inventory = build_inventory_velocity(
        [dict(row) for row in medicines],
        units_sold,
        purchase_rates,
        observation_days,
        store_age_days,
    )
    dead_stock = [item for item in inventory if item["classification"] == "dead"]
    estimated_cost = sum(
        float(item["estimated_stock_cost"])
        for item in dead_stock
        if item["estimated_stock_cost"] is not None
    )
    return {
        "history_days": observation_days,
        "inventory": inventory,
        "summary": {
            classification: sum(item["classification"] == classification for item in inventory)
            for classification in ("fast", "slow", "dead", "unclassified")
        },
        "estimated_dead_stock_cost": round(estimated_cost, 2),
        "cost_estimate_complete": all(
            item["estimated_stock_cost"] is not None for item in dead_stock
        ),
        "disclaimer": (
            "Velocity uses recorded POS sales during the available observation period. Dead-stock cost is an estimate "
            "based on each SKU's latest recorded purchase rate; it is not batch-level valuation or accounting advice."
        ),
    }


@router.get("/outbreak-signals")
def get_outbreak_signals(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, object]:
    store = db.execute(
        text("SELECT region FROM stores WHERE id = :owner_id"),
        {"owner_id": user.uid},
    ).first()
    if store is None or not store.region:
        return {
            "synthetic": False,
            "signals": [],
            "disclaimer": "A store region is required before regional aggregate estimates can be shown.",
        }
    region_key = _normalized_region(store.region)
    rows = db.execute(
        text(
            """
            SELECT
                topic,
                SUM(search_count) FILTER (
                    WHERE search_date >= CURRENT_DATE - INTERVAL '6 days'
                ) AS recent_count,
                SUM(search_count) FILTER (
                    WHERE search_date < CURRENT_DATE - INTERVAL '6 days'
                      AND search_date >= CURRENT_DATE - INTERVAL '29 days'
                ) AS prior_count
            FROM regional_search_topic_daily
            WHERE region_key = :region_key
              AND search_date >= CURRENT_DATE - INTERVAL '29 days'
            GROUP BY topic
            """
        ),
        {"region_key": region_key},
    ).mappings().all()
    signals = build_outbreak_estimates(
        [dict(row) for row in rows],
        datetime.now(ZoneInfo("Asia/Kolkata")).month,
    )
    synthetic = False
    if not rows and os.environ.get("APP_ENV", "production").strip().casefold() == "development":
        synthetic = True
        signals = [
            {
                "topic": "fever",
                "label": _TOPIC_LABELS["fever"],
                "recent_7d_searches": 11,
                "prior_23d_searches": 12,
                "seasonal_weight": 1.35,
                "adjusted_velocity_estimate": 1.77,
                "alert_level": "review",
                "action": "Review local safety-stock policy with an authorized wholesaler; no purchase quantity is calculated.",
                "is_outbreak_diagnosis": False,
                "synthetic": True,
            }
        ]
    return {
        "synthetic": synthetic,
        "signals": signals,
        "privacy": "Only broad topic and region/day counts are stored; raw search text, account IDs, and network addresses are not retained.",
        "disclaimer": "Statistical estimates of search interest only, not an outbreak declaration, diagnosis, purchase order, or medicine recommendation. Counts below five are suppressed.",
    }
