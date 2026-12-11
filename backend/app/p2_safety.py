"""Synthetic P2 care and commerce safety fixtures.

No function in this module prescribes, recommends, diagnoses, or approves a
clinical action. Real licensed sources and human professionals are required.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Literal


@dataclass(frozen=True)
class P2Decision:
    outcome: Literal["ALLOW", "BLOCK", "REQUIRE"]
    reason_codes: tuple[str, ...] = ()

    def as_dict(self) -> dict[str, object]:
        return {
            "outcome": self.outcome,
            "reason_codes": list(self.reason_codes),
            "mock_only": True,
        }


def substitution_comparison_decision(
    *,
    prescribed_brand: str | None,
    candidate_brand: str | None,
    composition: str | None,
    strength: str | None,
    dosage_form: str | None,
    candidate_composition: str | None,
    candidate_strength: str | None,
    candidate_dosage_form: str | None,
    narrow_therapeutic_index: bool | None,
    pharmacist_consent: bool,
) -> P2Decision:
    if not prescribed_brand or not candidate_brand:
        return P2Decision("BLOCK", ("brand_identity_missing",))
    if any(value is None for value in (composition, strength, dosage_form, candidate_composition, candidate_strength, candidate_dosage_form)):
        return P2Decision("BLOCK", ("exact_fields_missing",))
    if (composition, strength, dosage_form) != (candidate_composition, candidate_strength, candidate_dosage_form):
        return P2Decision("BLOCK", ("composition_strength_or_form_mismatch",))
    if narrow_therapeutic_index is not False:
        return P2Decision("BLOCK", ("nti_requires_external_review",))
    if not pharmacist_consent:
        return P2Decision("REQUIRE", ("pharmacist_signoff_required",))
    return P2Decision("ALLOW", ("comparison_only",))


def consult_or_lab_consent_decision(*, purpose_consent: bool, identity_verified: bool, provider_configured: bool) -> P2Decision:
    if not purpose_consent:
        return P2Decision("BLOCK", ("purpose_consent_missing",))
    if not identity_verified:
        return P2Decision("BLOCK", ("identity_unverified",))
    if not provider_configured:
        return P2Decision("REQUIRE", ("approved_provider_required",))
    return P2Decision("ALLOW")


def teleconsult_drug_list_decision(*, schedule: str | None, teleconsult_allowed: bool) -> P2Decision:
    normalized = (schedule or "").strip().upper()
    if normalized in {"X", "NDPS"}:
        return P2Decision("BLOCK", ("prohibited_schedule",))
    if teleconsult_allowed is not True:
        return P2Decision("BLOCK", ("not_in_approved_tele_drug_list",))
    return P2Decision("ALLOW")


def chronic_refill_decision(*, consent_granted: bool, prescription_valid: bool, pharmacist_confirmed: bool, monthly_user_confirmation: bool) -> P2Decision:
    if not consent_granted:
        return P2Decision("BLOCK", ("refill_consent_missing",))
    if not prescription_valid:
        return P2Decision("BLOCK", ("prescription_invalid",))
    if not pharmacist_confirmed:
        return P2Decision("REQUIRE", ("pharmacist_refill_review",))
    if not monthly_user_confirmation:
        return P2Decision("REQUIRE", ("monthly_confirmation_required",))
    return P2Decision("ALLOW")


def caregiver_alert_decision(*, caregiver_consent: bool, alert_type: str, patient_consent: bool) -> P2Decision:
    if not patient_consent:
        return P2Decision("BLOCK", ("patient_consent_missing",))
    if not caregiver_consent:
        return P2Decision("BLOCK", ("caregiver_consent_missing",))
    if alert_type not in {"refill", "missed_dose", "appointment"}:
        return P2Decision("BLOCK", ("unsupported_alert_type",))
    return P2Decision("ALLOW")


def urgent_order_decision(*, pharmacist_available: bool, identity_verified: bool, prescription_valid: bool, schedule_allowed: bool) -> P2Decision:
    if not identity_verified:
        return P2Decision("BLOCK", ("identity_unverified",))
    if not prescription_valid:
        return P2Decision("BLOCK", ("prescription_not_verified",))
    if not schedule_allowed:
        return P2Decision("BLOCK", ("schedule_not_allowed",))
    if not pharmacist_available:
        return P2Decision("REQUIRE", ("urgent_pharmacist_queue",))
    return P2Decision("ALLOW")


def cold_chain_decision(*, cold_chain_required: bool, temperature_evidence_present: bool, excursion_reported: bool) -> P2Decision:
    if not cold_chain_required:
        return P2Decision("ALLOW")
    if not temperature_evidence_present:
        return P2Decision("BLOCK", ("cold_chain_evidence_missing",))
    if excursion_reported:
        return P2Decision("BLOCK", ("cold_chain_excursion",))
    return P2Decision("ALLOW")


def adherence_reminder_decision(*, consent_granted: bool, schedule_text: str | None) -> P2Decision:
    if not consent_granted:
        return P2Decision("BLOCK", ("adherence_consent_missing",))
    if not schedule_text or not schedule_text.strip():
        return P2Decision("BLOCK", ("user_schedule_missing",))
    return P2Decision("ALLOW", ("repeat_user_schedule_verbatim",))
