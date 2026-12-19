from datetime import datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.store_pos import (
    PosCheckoutInput,
    _require_pos_operator,
    _resolve_schedule,
    checkout_pos,
)
from app.auth import AuthenticatedUser
from app.main import app
from app.models import Medicine, MedicineBatch, Sale
from app.services.pos_checkout import calculate_inclusive_tax, loose_unit_rate


def test_inclusive_gst_is_split_with_decimal_rounding():
    assert calculate_inclusive_tax(Decimal("118.00"), Decimal("18")) == (
        Decimal("100.00"),
        Decimal("9.00"),
        Decimal("9.00"),
    )
    assert calculate_inclusive_tax(Decimal("10.00"), Decimal("5")) == (
        Decimal("9.52"),
        Decimal("0.24"),
        Decimal("0.24"),
    )


def test_strip_unit_rate_preserves_fractional_rupee_precision():
    assert loose_unit_rate(Decimal("50.00"), 15) == Decimal("3.333333")


def test_pos_requires_prescriber_details_for_controlled_catalog_entries():
    medicine = SimpleNamespace(category="Other", prescription_required=False)
    catalog = SimpleNamespace(schedule_type="H1", is_active=True)

    assert _resolve_schedule(medicine, catalog) == ("H1", True)

    with pytest.raises(HTTPException) as raised:
        _resolve_schedule(
            SimpleNamespace(category="Schedule X", prescription_required=False),
            None,
        )
    assert raised.value.status_code == 403


def test_pos_checkout_input_rejects_duplicate_medicines():
    with pytest.raises(ValueError, match="only once"):
        PosCheckoutInput.model_validate(
            {
                "items": [
                    {"medicine_id": 1, "quantity": 1},
                    {"medicine_id": 1, "quantity": 2},
                ]
            }
        )


def test_pos_checkout_requires_authenticated_store_access():
    response = TestClient(app).post(
        "/api/store/pos/checkout",
        json={"items": [{"medicine_id": 1, "quantity": 1}]},
    )

    assert response.status_code == 401


def test_pos_access_is_limited_to_owner_or_sales_staff():
    owner = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )
    sales_staff = AuthenticatedUser(
        role="staff",
        uid="store-1",
        email="staff@example.test",
        name=None,
        staff_permissions=("sales",),
    )
    unauthorized_staff = AuthenticatedUser(
        role="staff",
        uid="store-1",
        email="staff@example.test",
        name=None,
        staff_permissions=("inventory",),
    )

    assert _require_pos_operator(owner) is owner
    assert _require_pos_operator(sales_staff) is sales_staff
    with pytest.raises(HTTPException) as raised:
        _require_pos_operator(unauthorized_staff)
    assert raised.value.status_code == 403


class _Scalars:
    def __init__(self, rows):
        self._rows = rows

    def all(self):
        return self._rows


class _PosDb:
    def __init__(self, medicines, batches):
        self.medicines = medicines
        self.batches = batches
        self.catalog = None
        self.added = []
        self.committed = False
        self.rolled_back = False
        self._stock = {batch.id: batch.total_loose_units for batch in batches}

    def scalars(self, statement):
        sql = str(statement)
        if "FROM medicines" in sql:
            return _Scalars(self.medicines)
        if "FROM medicine_batches" in sql:
            today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
            params = statement.compile().params
            medicine_id = next(
                value
                for key, value in params.items()
                if key.startswith("medicine_id") and isinstance(value, int)
            )
            return _Scalars(
                sorted(
                    (
                        batch
                        for batch in self.batches
                        if batch.medicine_id == medicine_id
                        and batch.expiry_date > today + timedelta(days=30)
                        and not batch.is_recalled
                        and batch.total_loose_units > 0
                    ),
                    key=lambda batch: (batch.expiry_date, batch.batch_number, batch.id),
                )
            )
        raise AssertionError(f"Unexpected query: {sql}")

    def scalar(self, statement):
        if "medicine_master_catalog" in str(statement):
            return self.catalog
        return None

    def flush(self):
        pass

    def get(self, model, batch_id):
        assert model is MedicineBatch
        return next((batch for batch in self.batches if batch.id == batch_id), None)

    def add(self, item):
        self.added.append(item)

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True
        self.added.clear()
        for batch in self.batches:
            batch.total_loose_units = self._stock[batch.id]


def _pos_medicine(medicine_id):
    return Medicine(
        id=medicine_id,
        owner_id="store-1",
        name=f"Medicine {medicine_id}",
        generic="",
        company="Example",
        category="Other",
        prescription_required=False,
    )


def _pos_batch(batch_id, medicine_id, expiry, units):
    return MedicineBatch(
        id=batch_id,
        store_id="store-1",
        medicine_id=medicine_id,
        batch_number=f"B-{batch_id}",
        expiry_date=expiry,
        mrp=Decimal("100.00"),
        purchase_rate=Decimal("70.00"),
        gst_slab=Decimal("5.00"),
        units_per_strip=10,
        total_loose_units=units,
        is_recalled=False,
    )


def test_pos_checkout_deducts_fefo_batches_and_records_tax_components():
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    earliest = _pos_batch(1, 1, today + timedelta(days=31), 10)
    next_batch = _pos_batch(2, 1, today + timedelta(days=60), 20)
    db = _PosDb([_pos_medicine(1)], [earliest, next_batch])
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )

    response = checkout_pos(
        PosCheckoutInput.model_validate(
            {"items": [{"medicine_id": 1, "quantity": 2, "unit": "strip"}]}
        ),
        user,
        db,
    )

    sales = [row for row in db.added if isinstance(row, Sale)]
    assert [sale.batch_number_snapshot for sale in sales] == ["B-1", "B-2"]
    assert [sale.quantity for sale in sales] == [10, 10]
    assert earliest.total_loose_units == 0
    assert next_batch.total_loose_units == 10
    assert response["totals"] == {
        "gross_amount": "200.00",
        "taxable_amount": "190.48",
        "cgst": "4.76",
        "sgst": "4.76",
    }
    assert db.committed is True
    assert db.rolled_back is False


def test_pos_checkout_rolls_back_earlier_lines_when_later_line_is_short():
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    first = _pos_batch(1, 1, today + timedelta(days=60), 10)
    second = _pos_batch(2, 2, today + timedelta(days=60), 1)
    db = _PosDb([_pos_medicine(1), _pos_medicine(2)], [first, second])
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )

    with pytest.raises(HTTPException) as raised:
        checkout_pos(
            PosCheckoutInput.model_validate(
                {
                    "items": [
                        {"medicine_id": 1, "quantity": 5},
                        {"medicine_id": 2, "quantity": 2},
                    ]
                }
            ),
            user,
            db,
        )

    assert raised.value.status_code == 409
    assert first.total_loose_units == 10
    assert second.total_loose_units == 1
    assert db.added == []
    assert db.committed is False
    assert db.rolled_back is True


def test_h1_checkout_requires_and_records_prescriber_details():
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    medicine = _pos_medicine(1)
    medicine.generic = "Example salt"
    medicine.strength = "500 mg"
    batch = _pos_batch(1, 1, today + timedelta(days=60), 10)
    db = _PosDb([medicine], [batch])
    db.catalog = SimpleNamespace(schedule_type="H1", is_active=True)
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )

    with pytest.raises(HTTPException) as raised:
        checkout_pos(
            PosCheckoutInput.model_validate(
                {"items": [{"medicine_id": 1, "quantity": 1}]}
            ),
            user,
            db,
        )
    assert raised.value.status_code == 422
    assert batch.total_loose_units == 10

    db.rolled_back = False
    response = checkout_pos(
        PosCheckoutInput.model_validate(
            {
                "items": [
                    {
                        "medicine_id": 1,
                        "quantity": 1,
                        "prescriber": {
                            "name": "Dr Example",
                            "registration_number": "REG-123",
                        },
                    }
                ]
            }
        ),
        user,
        db,
    )
    sale = next(row for row in db.added if isinstance(row, Sale))
    assert sale.schedule_type == "H1"
    assert sale.prescriber_name == "Dr Example"
    assert sale.prescriber_registration_number == "REG-123"
    assert response["items"][0]["schedule_type"] == "H1"
