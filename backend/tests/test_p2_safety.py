import unittest

from app.p2_safety import (
    adherence_reminder_decision,
    caregiver_alert_decision,
    chronic_refill_decision,
    cold_chain_decision,
    consult_or_lab_consent_decision,
    substitution_comparison_decision,
    teleconsult_drug_list_decision,
    urgent_order_decision,
)


class P2SafetyTests(unittest.TestCase):
    def test_substitution_requires_exact_fields_and_human_signoff(self):
        fields = dict(
            prescribed_brand="MOCK-BRAND",
            candidate_brand="MOCK-GENERIC",
            composition="mock salt",
            strength="500 mg",
            dosage_form="tablet",
            candidate_composition="mock salt",
            candidate_strength="500 mg",
            candidate_dosage_form="tablet",
            narrow_therapeutic_index=False,
            pharmacist_consent=True,
        )
        self.assertEqual(substitution_comparison_decision(**fields).outcome, "ALLOW")
        self.assertEqual(substitution_comparison_decision(**(fields | {"candidate_strength": "250 mg"})).outcome, "BLOCK")
        self.assertEqual(substitution_comparison_decision(**(fields | {"narrow_therapeutic_index": True})).outcome, "BLOCK")
        self.assertEqual(substitution_comparison_decision(**(fields | {"pharmacist_consent": False})).outcome, "REQUIRE")

    def test_consult_lab_and_teleconsult_fail_closed(self):
        self.assertEqual(consult_or_lab_consent_decision(purpose_consent=True, identity_verified=True, provider_configured=False).outcome, "REQUIRE")
        self.assertEqual(consult_or_lab_consent_decision(purpose_consent=False, identity_verified=True, provider_configured=True).outcome, "BLOCK")
        self.assertEqual(teleconsult_drug_list_decision(schedule="X", teleconsult_allowed=True).outcome, "BLOCK")
        self.assertEqual(teleconsult_drug_list_decision(schedule="H", teleconsult_allowed=False).outcome, "BLOCK")

    def test_chronic_refill_urgent_and_caregiver_controls(self):
        self.assertEqual(chronic_refill_decision(consent_granted=True, prescription_valid=True, pharmacist_confirmed=True, monthly_user_confirmation=True).outcome, "ALLOW")
        self.assertEqual(chronic_refill_decision(consent_granted=True, prescription_valid=True, pharmacist_confirmed=False, monthly_user_confirmation=True).outcome, "REQUIRE")
        self.assertEqual(caregiver_alert_decision(caregiver_consent=True, patient_consent=False, alert_type="refill").outcome, "BLOCK")
        self.assertEqual(urgent_order_decision(pharmacist_available=False, identity_verified=True, prescription_valid=True, schedule_allowed=True).outcome, "REQUIRE")

    def test_cold_chain_and_adherence_controls(self):
        self.assertEqual(cold_chain_decision(cold_chain_required=True, temperature_evidence_present=False, excursion_reported=False).outcome, "BLOCK")
        self.assertEqual(cold_chain_decision(cold_chain_required=True, temperature_evidence_present=True, excursion_reported=True).outcome, "BLOCK")
        self.assertEqual(adherence_reminder_decision(consent_granted=True, schedule_text="Take at 8 AM").outcome, "ALLOW")
        self.assertEqual(adherence_reminder_decision(consent_granted=True, schedule_text="").outcome, "BLOCK")


if __name__ == "__main__":
    unittest.main()
