import os
import unittest
from datetime import datetime, timezone
from unittest.mock import Mock, patch

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@localhost:5432/medicine"
)
os.environ.setdefault("APP_ENV", "test")

from app.auth import AuthenticatedUser
from app.main import (
    CustomerConsentInput,
    _send_customer_whatsapp_order_update,
    update_customer_consent,
)
from app.models import CustomerAuditEvent, CustomerConsent
from pydantic import ValidationError


class CustomerConsentTests(unittest.TestCase):
    def test_customer_can_grant_and_revoke_feature_consent_with_audit_events(self):
        user = AuthenticatedUser(
            uid="customer-1",
            email="customer@example.test",
            name=None,
            actor_uid="customer-1",
            role="customer",
        )
        db = Mock()
        db.get.return_value = None

        granted = update_customer_consent(
            CustomerConsentInput(
                purpose="claude_catalog_match",
                granted=True,
                notice_version="v1",
            ),
            user,
            db,
        )

        consent = db.add.call_args_list[0].args[0]
        grant_event = db.add.call_args_list[1].args[0]
        self.assertTrue(granted["granted"])
        self.assertEqual(consent.subject_uid, user.uid)
        self.assertTrue(consent.consented)
        self.assertIsNotNone(consent.consented_at)
        self.assertEqual(grant_event.event_type, "customer.consent.granted")
        db.commit.assert_called_once()

        db.reset_mock()
        db.get.return_value = consent
        revoked = update_customer_consent(
            CustomerConsentInput(
                purpose="claude_catalog_match",
                granted=False,
                notice_version="v1",
            ),
            user,
            db,
        )
        revoke_event = db.add.call_args_list[1].args[0]
        self.assertFalse(revoked["granted"])
        self.assertIsNotNone(consent.revoked_at)
        self.assertEqual(revoke_event.event_type, "customer.consent.revoked")

    def test_consent_scope_is_allowlisted_and_explicit(self):
        with self.assertRaises(ValidationError):
            CustomerConsentInput(
                purpose="medical_records",
                granted=True,
                notice_version="v1",
            )
        with self.assertRaises(ValidationError):
            CustomerConsentInput(
                purpose="medical_reports",
                granted="yes",
                notice_version="v1",
            )

    def test_whatsapp_order_updates_require_explicit_consent(self):
        consent = Mock(consented=True, revoked_at=None)
        db = Mock()
        db.get.return_value = consent
        user = AuthenticatedUser(
            uid="customer-1",
            email="customer@example.test",
            name=None,
            actor_uid="customer-1",
            role="customer",
        )

        with patch.dict(
            os.environ,
            {"WHATSAPP_NOTIFICATION_MODE": "api", "APP_ENV": "staging"},
        ), patch("app.main._send_whatsapp_order_update", return_value="accepted") as send:
            result = _send_customer_whatsapp_order_update(
                db, user.uid, "+919876543210"
            )

        self.assertEqual(result, "accepted")
        send.assert_called_once_with("+919876543210")
        db.rollback.assert_called_once()

        db.reset_mock()
        db.get.return_value = None
        with patch("app.main._send_whatsapp_order_update") as send:
            result = _send_customer_whatsapp_order_update(db, user.uid)
        self.assertEqual(result, "not_opted_in")
        send.assert_not_called()

    def test_audit_record_does_not_store_customer_content(self):
        event = CustomerAuditEvent(
            subject_uid="customer-1",
            actor_uid="customer-1",
            event_type="customer.consent.granted",
            resource_type="consent",
            resource_id="claude_catalog_match",
            created_at=datetime.now(timezone.utc),
        )
        self.assertFalse(hasattr(event, "payload"))
        self.assertFalse(hasattr(event, "body"))


if __name__ == "__main__":
    unittest.main()
