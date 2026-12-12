from __future__ import annotations

import base64
import os

from cryptography.fernet import Fernet


class FieldEncryptor:
    def __init__(self) -> None:
        self._fernet_key = os.getenv("LOCAL_FIELD_ENCRYPTION_KEY")
        self._local_fernet = Fernet(self._fernet_key.encode()) if self._fernet_key else None
        self.client = None
        self.key_name: str | None = None
        project_id = os.getenv("GOOGLE_CLOUD_PROJECT")
        if project_id:
            try:
                from google.cloud import kms

                self.client = kms.KeyManagementServiceClient()
                self.key_name = self.client.crypto_key_path(
                    project_id,
                    "asia-south1",
                    "medicine-dpdp-keyring",
                    "pii-envelope-key",
                )
            except Exception:
                self.client = None
                self.key_name = None

    def encrypt_field(self, plaintext: str | None) -> str | None:
        if not plaintext:
            return plaintext
        dek = Fernet.generate_key()
        cipher_text = Fernet(dek).encrypt(plaintext.encode("utf-8"))

        if self.client is not None and self.key_name is not None:
            kms_resp = self.client.encrypt(request={"name": self.key_name, "plaintext": dek})
            wrapped_dek = base64.b64encode(kms_resp.ciphertext).decode("ascii")
        else:
            if self._local_fernet is None:
                raise RuntimeError(
                    "Field encryption is unavailable: configure GOOGLE_CLOUD_PROJECT or LOCAL_FIELD_ENCRYPTION_KEY."
                )
            wrapped_dek = base64.b64encode(
                self._local_fernet.encrypt(dek)
            ).decode("ascii")

        payload = base64.b64encode(cipher_text).decode("ascii")
        return f"v1:{wrapped_dek}:{payload}"

    def decrypt_field(self, encrypted_value: str | None) -> str | None:
        if not encrypted_value or not encrypted_value.startswith("v1:"):
            return encrypted_value

        _, wrapped_dek_b64, payload_b64 = encrypted_value.split(":", 2)
        if self.client is not None and self.key_name is not None:
            kms_resp = self.client.decrypt(
                request={
                    "name": self.key_name,
                    "ciphertext": base64.b64decode(wrapped_dek_b64),
                }
            )
            dek = kms_resp.plaintext
        else:
            if self._local_fernet is None:
                raise RuntimeError(
                    "Field encryption is unavailable: configure GOOGLE_CLOUD_PROJECT or LOCAL_FIELD_ENCRYPTION_KEY."
                )
            dek = self._local_fernet.decrypt(base64.b64decode(wrapped_dek_b64))

        plaintext = Fernet(dek).decrypt(base64.b64decode(payload_b64))
        return plaintext.decode("utf-8")


field_encryptor = FieldEncryptor()
