"""Synthetic P3 ecosystem boundaries.

These fixtures never change stock, dispatch, claims, ABHA records, or clinical
state and require official providers and qualified review before activation.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class P3Decision:
    outcome: Literal["ALLOW", "BLOCK", "REQUIRE"]
    reason_codes: tuple[str, ...] = ()

    def as_dict(self) -> dict[str, object]:
        return {
            "outcome": self.outcome,
            "reason_codes": list(self.reason_codes),
            "mock_only": True,
        }


def supply_planning_decision(*, synthetic_records: bool, cold_chain_evidence: bool, approval_present: bool) -> P3Decision:
    if not synthetic_records:
        return P3Decision("BLOCK", ("real_supply_data_not_allowed",))
    if not approval_present:
        return P3Decision("REQUIRE", ("human_supply_review_required",))
    if not cold_chain_evidence:
        return P3Decision("REQUIRE", ("cold_chain_evidence_required",))
    return P3Decision("ALLOW", ("preview_only",))


def trust_signal_decision(*, source_verified: bool, independent_evidence: bool, human_reviewed: bool) -> P3Decision:
    if not source_verified:
        return P3Decision("BLOCK", ("signal_source_unverified",))
    if not independent_evidence:
        return P3Decision("REQUIRE", ("independent_evidence_required",))
    if not human_reviewed:
        return P3Decision("REQUIRE", ("human_investigation_required",))
    return P3Decision("ALLOW", ("investigation_only",))


def abha_consent_decision(*, purpose_consent: bool, abha_sandbox: bool, provider_terms_accepted: bool, legal_reviewed: bool) -> P3Decision:
    if not purpose_consent:
        return P3Decision("BLOCK", ("abha_purpose_consent_missing",))
    if not abha_sandbox:
        return P3Decision("BLOCK", ("production_abha_disabled",))
    if not provider_terms_accepted or not legal_reviewed:
        return P3Decision("REQUIRE", ("provider_and_legal_review_required",))
    return P3Decision("ALLOW", ("sandbox_preview_only",))


def model_governance_decision(*, kill_switch_enabled: bool, intended_purpose_documented: bool, eval_passed: bool, human_override_present: bool) -> P3Decision:
    if not kill_switch_enabled:
        return P3Decision("BLOCK", ("kill_switch_missing",))
    if not intended_purpose_documented:
        return P3Decision("BLOCK", ("intended_purpose_missing",))
    if not eval_passed:
        return P3Decision("REQUIRE", ("evaluation_gate_pending",))
    if not human_override_present:
        return P3Decision("BLOCK", ("human_override_missing",))
    return P3Decision("ALLOW", ("governed_preview_only",))


def partner_distribution_decision(*, contract_approved: bool, sandbox_only: bool, consented: bool, rate_limited: bool) -> P3Decision:
    if not contract_approved:
        return P3Decision("BLOCK", ("partner_contract_missing",))
    if not sandbox_only:
        return P3Decision("BLOCK", ("production_partner_disabled",))
    if not consented:
        return P3Decision("BLOCK", ("partner_purpose_consent_missing",))
    if not rate_limited:
        return P3Decision("BLOCK", ("partner_rate_limit_missing",))
    return P3Decision("ALLOW", ("sandbox_preview_only",))
