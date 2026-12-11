import unittest
from datetime import datetime, timedelta, timezone

from app.p1_governance import (
    append_audit_hash,
    breach_timer_decision,
    erasure_plan,
    grievance_timer_decision,
    guardian_consent_decision,
    latest_purpose_consent,
    otp_abuse_decision,
    payment_credential_check,
    registered_notification_template_decision,
    step_up_decision,
    verify_audit_chain,
)


UTC = timezone.utc


class P1GovernanceTests(unittest.TestCase):
    def test_latest_purpose_consent_and_withdrawal_is_fail_closed(self):
        events = [
            {"purpose": "payments", "granted": True, "notice_version": "v1", "recorded_at": "2026-12-10T10:00:00Z"},
            {"purpose": "payments", "granted": False, "notice_version": "v2", "recorded_at": "2026-12-11T10:00:00Z"},
        ]
        self.assertEqual(latest_purpose_consent(events, "payments").outcome, "BLOCK")
        self.assertEqual(latest_purpose_consent([], "payments").outcome, "BLOCK")

    def test_guardian_step_up_and_mfa_controls(self):
        self.assertEqual(guardian_consent_decision(is_minor=True, guardian_verified=False, consent_granted=True).outcome, "BLOCK")
        self.assertEqual(guardian_consent_decision(is_minor=True, guardian_verified=True, consent_granted=True).outcome, "ALLOW")
        now = datetime(2026, 12, 11, 12, tzinfo=UTC)
        self.assertEqual(step_up_decision(role="customer", action_sensitivity="sensitive", second_factor_present=True, verified_at=now, now=now).outcome, "BLOCK")
        self.assertEqual(step_up_decision(role="owner", action_sensitivity="sensitive", second_factor_present=False, verified_at=None, now=now).outcome, "REQUIRE")
        self.assertEqual(step_up_decision(role="owner", action_sensitivity="sensitive", second_factor_present=True, verified_at=now - timedelta(minutes=11), now=now).outcome, "REQUIRE")

    def test_otp_expiry_attempt_and_resend_limits(self):
        now = datetime(2026, 12, 11, 12, tzinfo=UTC)
        valid = dict(now=now, expires_at=now + timedelta(minutes=5), resend_locked_until=None)
        self.assertEqual(otp_abuse_decision(attempts=1, resend_count=1, **valid).outcome, "ALLOW")
        self.assertEqual(otp_abuse_decision(attempts=5, resend_count=1, **valid).outcome, "BLOCK")
        self.assertEqual(otp_abuse_decision(attempts=1, resend_count=3, **valid).outcome, "BLOCK")

    def test_audit_hash_chain_detects_changes(self):
        first, allow = append_audit_hash(None, {"action": "grant", "subject": "customer-1"})
        self.assertEqual(allow.outcome, "ALLOW")
        second, allow = append_audit_hash(first, {"action": "withdraw", "subject": "customer-1"})
        entries = [{"payload": {"action": "grant", "subject": "customer-1"}, "hash": first}, {"payload": {"action": "withdraw", "subject": "customer-1"}, "hash": second}]
        self.assertEqual(verify_audit_chain(entries).outcome, "ALLOW")
        entries[1]["payload"]["action"] = "changed"
        self.assertEqual(verify_audit_chain(entries).outcome, "BLOCK")

    def test_erasure_retains_only_explicit_legal_records(self):
        removable = erasure_plan(["customer_profile", "chat", "legal_audit_ledger", "breach_incident_record"])
        self.assertEqual(removable, ("chat", "customer_profile"))

    def test_grievance_and_breach_timers_escalate(self):
        now = datetime(2026, 12, 11, 12, tzinfo=UTC)
        grievance_due = now + timedelta(hours=12)
        self.assertEqual(grievance_timer_decision(now=now, acknowledged_at=None, resolution_due_at=grievance_due, status="open").outcome, "REQUIRE")
        breach_due = now - timedelta(hours=1)
        self.assertEqual(breach_timer_decision(discovered_at=now - timedelta(hours=73), now=now, notice_due_at=breach_due, incident_status="open").outcome, "REQUIRE")

    def test_registered_templates_and_payment_credentials_fail_closed(self):
        self.assertEqual(registered_notification_template_decision("order_status_v1", ["order_status_v1"]).outcome, "ALLOW")
        self.assertEqual(registered_notification_template_decision("unknown", ["order_status_v1"]).outcome, "BLOCK")
        self.assertEqual(payment_credential_check({"amount": 499}).outcome, "ALLOW")
        self.assertEqual(payment_credential_check({"card_number": "4111111111111111"}).outcome, "BLOCK")


if __name__ == "__main__":
    unittest.main()
