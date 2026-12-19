from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient

from app.api.store_owner_reports import (
    _month_bounds,
    build_capital_lock_rows,
    build_smart_po_rows,
    get_monthly_gst_summary,
)
from app.auth import AuthenticatedUser
from app.main import app


def test_capital_lock_uses_recorded_velocity_and_separates_blocked_stock():
    today = date(2026, 12, 19)
    rows = build_capital_lock_rows(
        [
            {
                "medicine_id": 1,
                "medicine_name": "Fast item",
                "total_loose_units": 100,
                "units_per_strip": 10,
                "purchase_rate": Decimal("80.00"),
                "expiry_date": today + timedelta(days=90),
                "is_recalled": False,
            },
            {
                "medicine_id": 1,
                "medicine_name": "Fast item",
                "total_loose_units": 20,
                "units_per_strip": 10,
                "purchase_rate": Decimal("80.00"),
                "expiry_date": today + timedelta(days=30),
                "is_recalled": False,
            },
            {
                "medicine_id": 2,
                "medicine_name": "Dead item",
                "total_loose_units": 1200,
                "units_per_strip": 10,
                "purchase_rate": Decimal("100.00"),
                "expiry_date": today + timedelta(days=90),
                "is_recalled": False,
            },
            {
                "medicine_id": 3,
                "medicine_name": "Unobserved item",
                "total_loose_units": 500,
                "units_per_strip": 10,
                "purchase_rate": Decimal("50.00"),
                "expiry_date": today + timedelta(days=90),
                "is_recalled": False,
            },
        ],
        {1: 300, 2: 200},
        today=today,
    )
    by_id = {row["medicine_id"]: row for row in rows}

    assert by_id[1]["classification"] == "fast"
    assert by_id[1]["blocked_units"] == 20
    assert by_id[2]["classification"] == "dead"
    assert by_id[3]["classification"] == "unclassified"
    suggestions = build_smart_po_rows(rows)
    assert suggestions[0]["medicine_id"] == 1
    assert suggestions[0]["draft_quantity_loose_units"] == 40


def test_gst_summary_uses_recorded_components_and_marks_legacy_rows_incomplete():
    class FakeResult:
        def mappings(self):
            return self

        def all(self):
            return [
                {
                    "gst_slab": Decimal("5.00"),
                    "sales_count": 1,
                    "gross_amount": Decimal("105.00"),
                    "taxable_amount": Decimal("100.00"),
                    "cgst_amount": Decimal("2.50"),
                    "sgst_amount": Decimal("2.50"),
                    "taxable_count": 1,
                    "cgst_count": 1,
                    "sgst_count": 1,
                },
                {
                    "gst_slab": None,
                    "sales_count": 1,
                    "gross_amount": Decimal("20.00"),
                    "taxable_amount": None,
                    "cgst_amount": None,
                    "sgst_amount": None,
                    "taxable_count": 0,
                    "cgst_count": 0,
                    "sgst_count": 0,
                },
            ]

    class FakeDb:
        def execute(self, *_args, **_kwargs):
            return FakeResult()

    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )
    response = get_monthly_gst_summary(user, FakeDb(), "2026-12")

    assert response["period"] == "2026-12"
    assert response["tax_breakdown_complete"] is False
    assert response["totals"]["gross_amount"] == "125.00"
    five_percent = next(row for row in response["slabs"] if row["gst_slab"] == "5.00")
    assert five_percent["cgst"] == "2.50"
    assert five_percent["sgst"] == "2.50"


def test_month_bounds_use_india_month_boundaries_and_validate_period():
    label, start, end = _month_bounds("2026-12")

    assert label == "2026-12"
    assert start.isoformat() == "2026-12-01T00:00:00+05:30"
    assert end.isoformat() == "2027-01-01T00:00:00+05:30"


def test_owner_report_routes_require_authentication():
    response = TestClient(app).get("/api/store/analytics/capital-lock")
    assert response.status_code == 401
