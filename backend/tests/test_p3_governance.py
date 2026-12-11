import unittest

from app.p3_governance import (
    abha_consent_decision,
    model_governance_decision,
    partner_distribution_decision,
    supply_planning_decision,
    trust_signal_decision,
)


class P3GovernanceTests(unittest.TestCase):
    def test_supply_planning_never_uses_real_records_or_unapproved_actions(self):
        self.assertEqual(supply_planning_decision(synthetic_records=True, cold_chain_evidence=True, approval_present=True).outcome, "ALLOW")
        self.assertEqual(supply_planning_decision(synthetic_records=False, cold_chain_evidence=True, approval_present=True).outcome, "BLOCK")
        self.assertEqual(supply_planning_decision(synthetic_records=True, cold_chain_evidence=False, approval_present=True).outcome, "REQUIRE")

    def test_trust_signals_require_verification_evidence_and_human_review(self):
        self.assertEqual(trust_signal_decision(source_verified=True, independent_evidence=True, human_reviewed=True).outcome, "ALLOW")
        self.assertEqual(trust_signal_decision(source_verified=False, independent_evidence=True, human_reviewed=True).outcome, "BLOCK")
        self.assertEqual(trust_signal_decision(source_verified=True, independent_evidence=False, human_reviewed=True).outcome, "REQUIRE")

    def test_abha_and_partner_routes_remain_sandbox_only(self):
        self.assertEqual(abha_consent_decision(purpose_consent=True, abha_sandbox=True, provider_terms_accepted=True, legal_reviewed=True).outcome, "ALLOW")
        self.assertEqual(abha_consent_decision(purpose_consent=True, abha_sandbox=False, provider_terms_accepted=True, legal_reviewed=True).outcome, "BLOCK")
        self.assertEqual(partner_distribution_decision(contract_approved=True, sandbox_only=True, consented=True, rate_limited=True).outcome, "ALLOW")
        self.assertEqual(partner_distribution_decision(contract_approved=True, sandbox_only=False, consented=True, rate_limited=True).outcome, "BLOCK")

    def test_model_governance_requires_kill_switch_purpose_eval_and_override(self):
        valid = dict(kill_switch_enabled=True, intended_purpose_documented=True, eval_passed=True, human_override_present=True)
        self.assertEqual(model_governance_decision(**valid).outcome, "ALLOW")
        self.assertEqual(model_governance_decision(**(valid | {"kill_switch_enabled": False})).outcome, "BLOCK")
        self.assertEqual(model_governance_decision(**(valid | {"eval_passed": False})).outcome, "REQUIRE")


if __name__ == "__main__":
    unittest.main()
