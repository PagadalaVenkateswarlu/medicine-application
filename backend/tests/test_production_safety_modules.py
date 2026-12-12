import os
import hashlib
import hmac

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test:test@localhost:5432/medicine",
)
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "test-project")

from app.api.whatsapp_webhook import verify_meta_signature


def test_field_encryptor_round_trip(monkeypatch):
    from cryptography.fernet import Fernet

    monkeypatch.setenv("LOCAL_FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    from app.core.kms_crypto import FieldEncryptor

    encryptor = FieldEncryptor()
    encrypted = encryptor.encrypt_field("demo patient")
    assert encrypted.startswith("v1:")
    assert encryptor.decrypt_field(encrypted) == "demo patient"


def test_meta_signature_requires_configured_secret(monkeypatch):
    monkeypatch.setenv("WHATSAPP_APP_SECRET", "test-secret")
    valid = "sha256=" + hmac.new(b"test-secret", b"test-body", hashlib.sha256).hexdigest()
    assert verify_meta_signature(b"test-body", valid) is True


def test_order_json_decrypts_authorized_envelope(monkeypatch):
    from types import SimpleNamespace
    from cryptography.fernet import Fernet

    monkeypatch.setenv("LOCAL_FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    from app.core.kms_crypto import FieldEncryptor
    from app.main import _jsonable_order

    encryptor = FieldEncryptor()
    monkeypatch.setattr("app.main.field_encryptor", encryptor)
    order = SimpleNamespace(
        id=42,
        owner_id="store-1",
        store_name="Test Pharmacy",
        customer_email="customer@example.test",
        customer_name="legacy-name",
        customer_phone="legacy-phone",
        delivery_address="legacy-address",
        customer_name_enc=encryptor.encrypt_field("Encrypted Name"),
        customer_phone_enc=encryptor.encrypt_field("+91 9999999999"),
        delivery_address_enc=encryptor.encrypt_field("Synthetic Address"),
        region="Hyderabad",
        items=[{"name": "Synthetic medicine", "quantity": 1}],
        sourcing_medicine_name=None,
        sourcing_quantity=None,
        region_postal_code="500001",
        bill=None,
        family_profile_id=None,
        status="requested",
        requires_pharmacist_review=True,
        clinical_guardrail_status="FLAGGED_PHARMACIST_REVIEW",
        pharmacist_verified_by=None,
        created_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc),
        updated_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc),
        prescription_scan=None,
    )

    payload = _jsonable_order(order)
    assert payload["customer_name"] == "Encrypted Name"
    assert payload["customer_phone"] == "+91 9999999999"
    assert payload["delivery_address"] == "Synthetic Address"


def test_split_order_rejects_pending_pharmacist_review():
    from fastapi import HTTPException
    from types import SimpleNamespace
    from unittest.mock import Mock
    from app.api.payments import create_split_order
    import asyncio

    db = Mock()
    db.execute.return_value.mappings.return_value.first.return_value = {
        "owner_id": "store-1",
        "clinical_guardrail_status": "FLAGGED_PHARMACIST_REVIEW",
    }
    user = SimpleNamespace(role="owner", uid="store-1", actor_uid="store-1")

    try:
        asyncio.run(
            create_split_order(
                "42",
                10000,
                "linked-account",
                1200,
                user,
                db,
            )
        )
    except HTTPException as error:
        assert error.status_code == 409
    else:
        raise AssertionError("Pending pharmacist review must block split-order creation")
