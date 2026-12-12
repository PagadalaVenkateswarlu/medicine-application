"""Firebase Cloud Messaging hooks that send only generic, non-sensitive events."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.orm import Session

from cryptography.fernet import InvalidToken
from firebase_admin.exceptions import FirebaseError
from google.api_core.exceptions import GoogleAPICallError

from app.core.kms_crypto import field_encryptor
from app.feature_flags import require_feature
from app.services.provider_adapters import ProviderUnavailable


_GENERIC_MESSAGES = {
    "order_update": ("Medicine order update", "There is an update to your order."),
    "refill_reminder": ("Medicine reminder", "Please review your medicine schedule."),
}


def send_customer_notification(
    db: Session,
    subject_uid: str,
    event_code: str,
    order_id: int | None = None,
    owner_uid: str | None = None,
) -> int:
    require_feature("push_notifications")
    if order_id is not None:
        if not owner_uid:
            raise ValueError("An owner UID is required for order notifications.")
        db.execute(
            text(
                "SELECT set_config('app.user_id', :owner_uid, true), "
                "set_config('app.actor_id', :owner_uid, true), "
                "set_config('app.push_order_id', :order_id, true)"
            ),
            {"owner_uid": owner_uid, "order_id": str(order_id)},
        )
    try:
        title, body = _GENERIC_MESSAGES[event_code]
    except KeyError as error:
        raise ValueError("Unsupported push notification event.") from error
    try:
        import firebase_admin.messaging as messaging
    except ImportError as error:
        raise ProviderUnavailable("Firebase Cloud Messaging is not installed.") from error

    tokens = db.execute(
        text(
            """
            SELECT token_enc
            FROM push_devices
            WHERE subject_uid = :subject_uid AND revoked_at IS NULL
              AND EXISTS (
                  SELECT 1 FROM customer_consents
                  WHERE subject_uid = :subject_uid
                    AND purpose = 'push_notifications'
                    AND consented IS TRUE AND revoked_at IS NULL
              )
            """
        ),
        {"subject_uid": subject_uid},
    ).scalars().all()
    sent = 0
    for encrypted_token in tokens:
        try:
            token = field_encryptor.decrypt_field(encrypted_token)
        except (InvalidToken, GoogleAPICallError, RuntimeError, ValueError) as error:
            raise ProviderUnavailable("A stored push token could not be decrypted.") from error
        if not token:
            raise ProviderUnavailable("A stored push token is empty.")
        try:
            result = messaging.send(
                messaging.Message(
                    notification=messaging.Notification(title=title, body=body),
                    token=token,
                )
            )
        except FirebaseError as error:
            raise ProviderUnavailable("Firebase Cloud Messaging delivery failed.") from error
        if not result:
            raise ProviderUnavailable("Firebase Cloud Messaging did not confirm delivery.")
        sent += 1
    return sent
