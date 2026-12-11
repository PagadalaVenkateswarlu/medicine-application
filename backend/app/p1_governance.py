"""Synthetic P1 privacy and governance helpers.

These deterministic helpers support synthetic tests only. They do not prove
DPDP compliance, breach reporting, audit tamper evidence, or real account
deletion.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Iterable, Literal


@dataclass(frozen=True)
class GovernanceDecision:
    outcome: Literal["ALLOW", "BLOCK", "REQUIRE"]
    reason_codes: tuple[str, ...] = ()

    def as_dict(self) -> dict[str, object]:
        return {
            "outcome": self.outcome,
            "reason_codes": list(self.reason_codes),
            "mock_only": True,
        }


def latest_purpose_consent(events: Iterable[dict[str, object]], purpose: str) -> GovernanceDecision:
    matching = [event for event in events if event.get("purpose") == purpose]
    if not matching:
        return GovernanceDecision("BLOCK", ("consent_missing",))
    latest = max(
        matching,
        key=lambda event: str(event.get("recorded_at") or ""),
    )
    if latest.get("granted") is not True:
        return GovernanceDecision("BLOCK", ("consent_withdrawn",))
    if not isinstance(latest.get("notice_version"), str) or not latest["notice_version"]:
        return GovernanceDecision("BLOCK", ("notice_version_missing",))
    return GovernanceDecision("ALLOW")


def guardian_consent_decision(*, is_minor: bool, guardian_verified: bool, consent_granted: bool) -> GovernanceDecision:
    if not is_minor:
        return GovernanceDecision("ALLOW")
    if not guardian_verified:
        return GovernanceDecision("BLOCK", ("guardian_verification_missing",))
    if not consent_granted:
        return GovernanceDecision("BLOCK", ("guardian_consent_missing",))
    return GovernanceDecision("ALLOW")


def step_up_decision(*, role: str, action_sensitivity: str, second_factor_present: bool, verified_at: datetime | None, now: datetime, max_age_minutes: int = 10) -> GovernanceDecision:
    privileged = role in {"owner", "staff", "platform_admin", "pharmacist"}
    if action_sensitivity not in {"standard", "sensitive", "critical"}:
        return GovernanceDecision("BLOCK", ("unknown_action_sensitivity",))
    if action_sensitivity == "standard":
        return GovernanceDecision("ALLOW")
    if not privileged:
        return GovernanceDecision("BLOCK", ("privileged_role_required",))
    if not second_factor_present:
        return GovernanceDecision("REQUIRE", ("step_up_required",))
    if verified_at is None:
        return GovernanceDecision("REQUIRE", ("step_up_timestamp_missing",))
    if verified_at.tzinfo is None or now.tzinfo is None:
        return GovernanceDecision("BLOCK", ("timezone_required",))
    if verified_at > now or now - verified_at > timedelta(minutes=max_age_minutes):
        return GovernanceDecision("REQUIRE", ("step_up_expired",))
    return GovernanceDecision("ALLOW")


def otp_abuse_decision(*, attempts: int, resend_count: int, now: datetime, expires_at: datetime, resend_locked_until: datetime | None) -> GovernanceDecision:
    if attempts < 0 or resend_count < 0:
        return GovernanceDecision("BLOCK", ("invalid_abuse_counter",))
    if expires_at.tzinfo is None or now.tzinfo is None:
        return GovernanceDecision("BLOCK", ("timezone_required",))
    if now > expires_at:
        return GovernanceDecision("BLOCK", ("otp_expired",))
    if attempts >= 5:
        return GovernanceDecision("BLOCK", ("otp_attempt_limit",))
    if resend_count >= 3:
        return GovernanceDecision("BLOCK", ("otp_resend_limit",))
    if resend_locked_until is not None and now < resend_locked_until:
        return GovernanceDecision("BLOCK", ("otp_resend_locked",))
    return GovernanceDecision("ALLOW")


def append_audit_hash(previous_hash: str | None, payload: dict[str, object]) -> tuple[str, GovernanceDecision]:
    canonical = repr(sorted(payload.items())).encode("utf-8")
    prefix = previous_hash or "0" * 64
    if not isinstance(previous_hash, str) or (previous_hash and len(previous_hash) != 64):
        if previous_hash:
            return "", GovernanceDecision("BLOCK", ("invalid_previous_audit_hash",))
    digest = hashlib.sha256(prefix.encode("ascii") + canonical).hexdigest()
    return digest, GovernanceDecision("ALLOW")


def verify_audit_chain(entries: Iterable[dict[str, object]]) -> GovernanceDecision:
    previous: str | None = None
    for entry in entries:
        payload = entry.get("payload")
        current = entry.get("hash")
        if not isinstance(payload, dict) or not isinstance(current, str):
            return GovernanceDecision("BLOCK", ("audit_entry_malformed",))
        expected, decision = append_audit_hash(previous, payload)
        if decision.outcome != "ALLOW" or current != expected:
            return GovernanceDecision("BLOCK", ("audit_chain_tampered",))
        previous = current
    return GovernanceDecision("ALLOW")


def erasure_plan(record_types: Iterable[str]) -> tuple[str, ...]:
    retained = {
        "legal_audit_ledger",
        "tax_invoice_record",
        "breach_incident_record",
    }
    removable = tuple(sorted(set(record_types) - retained))
    return removable


def grievance_timer_decision(*, now: datetime, acknowledged_at: datetime | None, resolution_due_at: datetime, status: str) -> GovernanceDecision:
    if status in {"resolved", "closed"}:
        return GovernanceDecision("ALLOW")
    if acknowledged_at is None and now >= resolution_due_at - timedelta(hours=24):
        return GovernanceDecision("REQUIRE", ("grievance_acknowledgement_due",))
    if now >= resolution_due_at:
        return GovernanceDecision("REQUIRE", ("grievance_resolution_escalation",))
    return GovernanceDecision("ALLOW")


def breach_timer_decision(*, discovered_at: datetime, now: datetime, notice_due_at: datetime, incident_status: str) -> GovernanceDecision:
    if incident_status in {"reported", "closed"}:
        return GovernanceDecision("ALLOW")
    if now >= discovered_at + timedelta(hours=72) and now < notice_due_at:
        return GovernanceDecision("REQUIRE", ("breach_notice_deadline",))
    if now >= notice_due_at:
        return GovernanceDecision("REQUIRE", ("breach_escalation",))
    return GovernanceDecision("ALLOW")


def registered_notification_template_decision(template_id: str | None, registered_templates: Iterable[str]) -> GovernanceDecision:
    if not template_id:
        return GovernanceDecision("BLOCK", ("notification_template_missing",))
    if template_id not in set(registered_templates):
        return GovernanceDecision("BLOCK", ("notification_template_unregistered",))
    return GovernanceDecision("ALLOW")


def payment_credential_check(payload: dict[str, object]) -> GovernanceDecision:
    forbidden = {
        "card_number",
        "cvv",
        "upi_pin",
        "otp",
        "password",
        "secret",
        "client_secret",
        "private_key",
    }
    found = forbidden.intersection(
        str(key).strip().casefold() for key in payload
    )
    if found:
        return GovernanceDecision("BLOCK", tuple(sorted(f"credential_{key}" for key in found)))
    return GovernanceDecision("ALLOW")
