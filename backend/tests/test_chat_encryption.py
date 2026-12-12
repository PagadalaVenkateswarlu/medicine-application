import os
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test:test@localhost:5432/medicine",
)
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "test-project")


def test_chat_messages_encrypt_on_write_and_decrypt_for_authorized_views(monkeypatch):
    from cryptography.fernet import Fernet

    monkeypatch.setenv("LOCAL_FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    from app.auth import AuthenticatedUser
    from app.core.kms_crypto import FieldEncryptor
    from app.main import (
        CustomerChatInput,
        OwnerChatReplyInput,
        list_customer_chat,
        list_store_chat,
        reply_store_chat,
        send_customer_chat,
    )

    encryptor = FieldEncryptor()
    user = AuthenticatedUser(
        uid="customer-1",
        email="customer@example.test",
        name=None,
        actor_uid="customer-1",
        role="customer",
    )
    store = SimpleNamespace(id="store-1")
    db = Mock()
    db.get.return_value = store
    db.scalar.return_value = None
    db.scalars.return_value.all.return_value = []
    saved_messages = []

    def save_messages(messages):
        for index, message in enumerate(messages, start=1):
            message.id = index
            message.created_at = datetime.now(timezone.utc)
        saved_messages.extend(messages)

    db.add_all.side_effect = save_messages
    with (
        patch("app.main.field_encryptor", encryptor),
        patch("app.main._public_storefront_is_available", return_value=True),
        patch("app.main._store_chat_bot_reply", return_value="Fixed safe reply"),
    ):
        response = send_customer_chat(
            CustomerChatInput(store_id="store-1", body="My order question"),
            user,
            db,
        )

        assert all(message.body.startswith("v1:") for message in saved_messages)
        assert encryptor.decrypt_field(saved_messages[0].body) == "My order question"
        assert response["body"] == "My order question"
        assert response["bot_message"]["body"] == "Fixed safe reply"

        legacy = SimpleNamespace(
            id=3,
            thread_id=saved_messages[0].thread_id,
            sender="customer",
            body="legacy plaintext",
            created_at=datetime.now(timezone.utc),
            customer_uid="customer-1",
            customer_email=user.email,
        )
        customer_db = Mock()
        customer_db.scalars.return_value.all.return_value = [saved_messages[0], legacy]
        customer_rows = list_customer_chat("store-1", user, customer_db)
        assert [row["body"] for row in customer_rows] == [
            "My order question",
            "legacy plaintext",
        ]

        owner_db = Mock()
        owner_db.scalars.return_value.all.return_value = [*saved_messages, legacy]
        owner_rows = list_store_chat(
            AuthenticatedUser(
                uid="store-1",
                email="owner@example.test",
                name=None,
                role="owner",
            ),
            owner_db,
        )
        assert owner_rows[0]["messages"][0]["body"] == "My order question"
        assert owner_rows[0]["messages"][2]["body"] == "legacy plaintext"

        reply_db = Mock()
        reply_db.scalar.return_value = saved_messages[0]
        reply_db.add.side_effect = lambda message: setattr(
            message, "created_at", datetime.now(timezone.utc)
        )
        reply = reply_store_chat(
            saved_messages[0].thread_id,
            OwnerChatReplyInput(body="Owner response"),
            AuthenticatedUser(
                uid="store-1",
                email="owner@example.test",
                name=None,
                role="owner",
            ),
            reply_db,
        )
        stored_reply = reply_db.add.call_args.args[0]
        assert stored_reply.body.startswith("v1:")
        assert encryptor.decrypt_field(stored_reply.body) == "Owner response"
        assert reply["body"] == "Owner response"
