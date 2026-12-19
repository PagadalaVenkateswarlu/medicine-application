from datetime import date
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.store_purchases import BatchIntakeInput, import_reviewed_batches
from app.auth import AuthenticatedUser
from app.main import app
from app.services.supplier_invoice_parser import parse_supplier_invoice_text


def test_invoice_parser_returns_only_fully_labeled_batch_candidates():
    text = (
        "Paracetamol 500 mg BATCH NO: AB-123 EXP: 08/2027 "
        "QTY: 10 MRP: 100.00 RATE: 80.00\n"
        "Unstructured text without labeled batch details"
    )

    candidates = parse_supplier_invoice_text(text)

    assert candidates == [
        {
            "line_number": 1,
            "medicine_description": "Paracetamol 500 mg",
            "batch_number": "AB-123",
            "expiry_date": "2027-08-31",
            "quantity": 10,
            "mrp_per_strip": "100.00",
            "purchase_rate_per_strip": "80.00",
            "requires_manual_confirmation": True,
        }
    ]


def test_batch_intake_rejects_unsupported_gst_and_duplicate_lines():
    valid_line = {
        "medicine_id": 1,
        "batch_number": "B-1",
        "expiry_date": "2027-12-31",
        "mrp_per_strip": "100.00",
        "purchase_rate_per_strip": "80.00",
        "gst_slab": "5",
        "units_per_strip": 10,
        "quantity": 2,
    }

    with pytest.raises(ValueError, match="GST slab"):
        BatchIntakeInput.model_validate(
            {"confirm_import": True, "batches": [{**valid_line, "gst_slab": "7"}]}
        )
    with pytest.raises(ValueError, match="only once"):
        BatchIntakeInput.model_validate(
            {
                "confirm_import": True,
                "batches": [valid_line, {**valid_line, "batch_number": "b-1"}],
            }
        )


def test_reviewed_batch_import_creates_store_scoped_batch_and_purchase():
    class FakeDb:
        def __init__(self):
            self.added = []
            self.committed = False
            self.existing_batches = []

        def scalars(self, _statement):
            if "medicine_batches" in str(_statement):
                return SimpleNamespace(all=lambda: self.existing_batches)
            return SimpleNamespace(
                all=lambda: [
                    SimpleNamespace(id=1, name="Paracetamol 500 mg", company="Example")
                ]
            )

        def scalar(self, _statement):
            return None

        def add(self, item):
            self.added.append(item)

        def commit(self):
            self.committed = True

    body = BatchIntakeInput.model_validate(
        {
            "invoice_reference": "INV-2027-01",
            "confirm_import": True,
            "batches": [
                {
                    "medicine_id": 1,
                    "batch_number": "B-100",
                    "expiry_date": "2027-12-31",
                    "mrp_per_strip": "100.00",
                    "purchase_rate_per_strip": "80.00",
                    "gst_slab": "5",
                    "hsn_code": "300490",
                    "units_per_strip": 10,
                    "quantity": 3,
                    "quantity_unit": "strip",
                }
            ],
        }
    )
    db = FakeDb()
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )
    with patch("app.api.store_purchases.require_feature"):
        response = import_reviewed_batches(body, user, db)

    batch = next(item for item in db.added if hasattr(item, "total_loose_units"))
    purchase = next(item for item in db.added if hasattr(item, "quantity_unit"))
    assert response["inventory_changed"] is True
    assert batch.store_id == "store-1"
    assert batch.total_loose_units == 30
    assert purchase.owner_id == "store-1"
    assert purchase.quantity == 3
    assert purchase.quantity_unit == "strip"
    assert purchase.amount == Decimal("240.00")
    assert db.committed is True


def test_reviewed_batch_import_rejects_pack_size_conflict():
    class FakeDb:
        def scalars(self, statement):
            if "medicine_batches" in str(statement):
                return SimpleNamespace(
                    all=lambda: [
                        SimpleNamespace(
                            medicine_id=1,
                            batch_number="EXISTING",
                            units_per_strip=10,
                        )
                    ]
                )
            return SimpleNamespace(
                all=lambda: [
                    SimpleNamespace(id=1, name="Paracetamol 500 mg", company="Example")
                ]
            )

        def rollback(self):
            pass

    body = BatchIntakeInput.model_validate(
        {
            "confirm_import": True,
            "batches": [
                {
                    "medicine_id": 1,
                    "batch_number": "B-100",
                    "expiry_date": "2027-12-31",
                    "mrp_per_strip": "100.00",
                    "purchase_rate_per_strip": "80.00",
                    "gst_slab": "5",
                    "units_per_strip": 12,
                    "quantity": 3,
                }
            ],
        }
    )
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )
    with (
        patch("app.api.store_purchases.require_feature"),
        pytest.raises(HTTPException) as raised,
    ):
        import_reviewed_batches(body, user, FakeDb())

    assert raised.value.status_code == 409
    assert "pack sizes disagree" in raised.value.detail


def test_batch_import_requires_explicit_owner_confirmation():
    body = BatchIntakeInput.model_validate(
        {
            "batches": [
                {
                    "medicine_id": 1,
                    "batch_number": "B-100",
                    "expiry_date": "2027-12-31",
                    "mrp_per_strip": "100.00",
                    "purchase_rate_per_strip": "80.00",
                    "gst_slab": "5",
                    "units_per_strip": 10,
                    "quantity": 3,
                }
            ]
        }
    )
    user = AuthenticatedUser(
        role="owner",
        uid="store-1",
        email="owner@example.test",
        name=None,
    )
    with (
        patch("app.api.store_purchases.require_feature"),
        pytest.raises(HTTPException) as raised,
    ):
        import_reviewed_batches(body, user, SimpleNamespace())
    assert raised.value.status_code == 422


def test_supplier_scan_route_requires_authentication():
    response = TestClient(app).post(
        "/api/store/purchases/scan-invoice",
        files={"file": ("invoice.png", b"not-an-image", "image/png")},
    )

    assert response.status_code == 401
