from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

from app.api.store_compliance_audit import (
    StoreReceiptSettingsInput,
    extract_supplier_invoice_text,
    get_store_receipt_settings,
    save_store_receipt_settings,
)
from app.main import TransactionInput, app, record_transaction


def _png_bytes() -> bytes:
    from io import BytesIO

    buffer = BytesIO()
    Image.new("RGB", (20, 20), color="white").save(buffer, format="PNG")
    return buffer.getvalue()


def test_supplier_invoice_ocr_uses_local_tesseract_without_persisting_image():
    with (
        patch("app.api.store_compliance_audit.shutil.which", return_value="/usr/bin/tesseract"),
        patch(
            "app.api.store_compliance_audit.subprocess.run",
            return_value=SimpleNamespace(returncode=0, stdout=b"GST INVOICE 123"),
        ) as run,
    ):
        text = extract_supplier_invoice_text(_png_bytes())

    assert text == "GST INVOICE 123"
    assert run.call_args.args[0][:3] == ["/usr/bin/tesseract", "stdin", "stdout"]
    assert run.call_args.kwargs["input"].startswith(b"\x89PNG")


def test_supplier_invoice_ocr_reports_missing_local_ocr_and_invalid_images():
    with patch("app.api.store_compliance_audit.shutil.which", return_value=None):
        with pytest.raises(HTTPException) as unavailable:
            extract_supplier_invoice_text(_png_bytes())
    assert unavailable.value.status_code == 503

    with pytest.raises(HTTPException) as invalid:
        extract_supplier_invoice_text(b"not an image")
    assert invalid.value.status_code == 422


def test_receipt_settings_validate_identifiers_and_require_owner_authentication():
    settings = StoreReceiptSettingsInput(
        form20_license_number="DL-20-123",
        gstin="27abcde1234f1z5",
        upi_vpa="merchant@bank",
        confirm_self_reported=True,
    )
    assert settings.gstin == "27ABCDE1234F1Z5"

    with pytest.raises(ValueError, match="GSTIN"):
        StoreReceiptSettingsInput(gstin="not-a-gstin", confirm_self_reported=True)

    response = TestClient(app).get("/api/store/compliance/receipt-settings")
    assert response.status_code == 401
    response = TestClient(app).get("/api/store/analytics/inventory-velocity")
    assert response.status_code == 401
    response = TestClient(app).post(
        "/api/store/compliance/supplier-invoice-ocr",
        files={"file": ("invoice.png", _png_bytes(), "image/png")},
    )
    assert response.status_code == 401


def test_receipt_settings_are_saved_as_owner_scoped_self_reported_data():
    class FakeDb:
        def __init__(self):
            self.added = []
            self.committed = False

        def get(self, _model, key):
            assert key == ("store-1", "store_receipt")
            return None

        def add(self, item):
            self.added.append(item)

        def commit(self):
            self.committed = True

    db = FakeDb()
    user = SimpleNamespace(uid="store-1", actor_uid="store-1")
    body = StoreReceiptSettingsInput(
        form20_license_number="DL-20-123",
        gstin="27ABCDE1234F1Z5",
        upi_vpa="merchant@bank",
        confirm_self_reported=True,
    )
    with patch("app.api.store_compliance_audit.require_feature"):
        result = save_store_receipt_settings(body, user, db)

    assert result["self_reported"] is True
    assert result["independently_verified"] is False
    collection = next(item for item in db.added if getattr(item, "collection", None) == "store_receipt")
    assert collection.owner_id == "store-1"
    assert collection.payload[0]["gstin"] == "27ABCDE1234F1Z5"
    assert db.committed is True
    with patch("app.api.store_compliance_audit.require_feature"):
        stored = get_store_receipt_settings(user, SimpleNamespace(
            get=lambda _model, _key: SimpleNamespace(payload=collection.payload)
        ))
    assert stored["upi_vpa"] == "merchant@bank"


def test_pos_gst_slab_is_optional_and_limited_to_supported_rates():
    transaction = TransactionInput(
        type="sale",
        medicineId=7,
        quantity=1,
        unitPrice="10.00",
        gst_slab=12,
    )
    assert str(transaction.gst_slab) == "12"
    assert TransactionInput(
        type="sale",
        medicineId=7,
        quantity=1,
        unitPrice="10.00",
    ).gst_slab is None

    with pytest.raises(ValueError, match="GST slab"):
        TransactionInput(
            type="sale",
            medicineId=7,
            quantity=1,
            unitPrice="10.00",
            gst_slab=7,
        )

    with pytest.raises(HTTPException) as rejected_staff:
        record_transaction(
            transaction,
            SimpleNamespace(role="staff", staff_permissions=("sales",), uid="staff-1"),
            None,
        )
    assert rejected_staff.value.status_code == 403
