"""Deterministic order grouping and non-binding delivery quote helpers."""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from math import asin, cos, radians, sin, sqrt
from collections.abc import Callable
from typing import TypeVar


T = TypeVar("T")


def group_by_store(items: list[T], store_id_of: Callable[[T], str]) -> dict[str, list[T]]:
    grouped: dict[str, list[T]] = defaultdict(list)
    for item in items:
        store_id = store_id_of(item)
        grouped[str(store_id)].append(item)
    return dict(grouped)


def distance_km(origin: tuple[float, float], destination: tuple[float, float]) -> float:
    lat1, lon1 = origin
    lat2, lon2 = destination
    earth_radius_km = 6371.0088
    delta_lat = radians(lat2 - lat1)
    delta_lon = radians(lon2 - lon1)
    a = sin(delta_lat / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(delta_lon / 2) ** 2
    return earth_radius_km * 2 * asin(sqrt(a))


def synthetic_delivery_quote(
    tier: str,
    origin: tuple[float, float],
    destination: tuple[float, float],
    cold_chain_required: bool,
) -> dict[str, object]:
    if tier not in {"local", "pan_india"}:
        raise ValueError("Delivery tier must be local or pan_india.")
    km = distance_km(origin, destination)
    if tier == "local" and km > 50:
        raise ValueError("Local delivery is limited to 50 km.")
    if cold_chain_required:
        raise ValueError("Cold-chain dispatch is not enabled without a verified provider.")
    base = Decimal("40.00") if tier == "local" else Decimal("120.00")
    return {
        "tier": tier,
        "distance_km": round(km, 1),
        "estimated_fee_inr": str(base),
        "is_non_binding": True,
        "booking_created": False,
        "mode": "synthetic_preview",
    }
