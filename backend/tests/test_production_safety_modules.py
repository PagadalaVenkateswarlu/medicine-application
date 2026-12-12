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
