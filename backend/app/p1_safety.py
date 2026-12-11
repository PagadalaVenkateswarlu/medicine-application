"""Synthetic P1 fail-closed safety rules.

These functions are fixtures for development and synthetic staging only. They
must not be used for real prescribing, dispensing, licensing, or product
selection.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Iterable


@dataclass(frozen=True)
class RuleDecision:
    outcome: str
    reason_codes: tuple[str, ...] = ()

    def as_dict(self) -> dict[str, object]:
        return {"outcome": self.outcome, "reason_codes": list(self.reason_codes), "mock_only": True}


def evaluate_schedule(schedule: str | None, *, source_is_mock: bool = True) -> RuleDecision:
    if source_is_mock is False:
        return RuleDecision("BLOCK", ("licensed_source_required",))
    normalized = (schedule or "").strip().upper()
    if normalized in {"X", "NDPS"}:
        return RuleDecision("BLOCK", ("prohibited_schedule",))
    if normalized not in {"OTC", "G", "H", "H1"}:
        return RuleDecision("BLOCK", ("unknown_schedule",))
    return RuleDecision("ALLOW")


def evaluate_prescription(
    *,
    prescription_status: str | None,
    expires_on: date | None,
    patient_uid: str | None,
    order_patient_uid: str | None,
    prescribed_quantity: int | None,
    dispensed_quantity: int = 0,
    today: date,
) -> RuleDecision:
    codes: list[str] = []
    if prescription_status is None:
        codes.append("prescription_missing")
    elif prescription_status == "submitted" or prescription_status == "in_review":
        return RuleDecision("REQUIRE", ("pharmacist_review",))
    elif prescription_status == "rejected" or prescription_status == "revoked":
        return RuleDecision("BLOCK", ("prescription_rejected",))
    elif prescription_status != "reviewed":
        codes.append("prescription_status_unknown")

    if expires_on is None or expires_on < today:
        codes.append("prescription_expired")
    if not patient_uid or patient_uid != order_patient_uid:
        codes.append("patient_mismatch")
    if prescribed_quantity is None or prescribed_quantity <= 0:
        codes.append("prescribed_quantity_invalid")
    elif dispensed_quantity < 0 or dispensed_quantity > prescribed_quantity:
        codes.append("dispensed_quantity_exceeds_rx")
    if codes:
        return RuleDecision("BLOCK", tuple(dict.fromkeys(codes)))
    return RuleDecision("ALLOW")


def evaluate_remaining_quantity(prescribed_quantity: int, previously_dispensed: int, requested: int) -> RuleDecision:
    if prescribed_quantity <= 0:
        return RuleDecision("BLOCK", ("prescribed_quantity_invalid",))
    if previously_dispensed < 0 or requested <= 0:
        return RuleDecision("BLOCK", ("invalid_quantity",))
    remaining = prescribed_quantity - previously_dispensed
    if remaining < 0:
        return RuleDecision("BLOCK", ("dispensed_quantity_corrupt",))
    if requested > remaining:
        return RuleDecision("BLOCK", ("quantity_exceeds_remaining_rx",))
    return RuleDecision("ALLOW")


def evaluate_mrp(price_paise: int | None, mrp_paise: int | None) -> RuleDecision:
    if price_paise is None or mrp_paise is None:
        return RuleDecision("BLOCK", ("price_or_mrp_missing",))
    if price_paise < 0 or mrp_paise <= 0:
        return RuleDecision("BLOCK", ("invalid_paise_amount",))
    if price_paise > mrp_paise:
        return RuleDecision("BLOCK", ("price_exceeds_mrp",))
    return RuleDecision("ALLOW")


def rupees_to_paise(value: str | int | float | Decimal) -> int | None:
    try:
        amount = Decimal(str(value))
        paise = amount * 100
        if paise != paise.to_integral_value():
            return None
        return int(paise)
    except (InvalidOperation, ValueError, TypeError):
        return None


def evaluate_dispatch(
    *,
    pharmacist_check_status: str | None,
    pharmacist_role: str | None,
    pharmacist_store_uid: str | None,
    order_store_uid: str | None,
    registration_valid: bool | None,
) -> RuleDecision:
    codes: list[str] = []
    if pharmacist_check_status is None:
        codes.append("pharmacist_check_missing")
    elif pharmacist_check_status != "approved":
        codes.append("pharmacist_check_not_approved")
    if pharmacist_role != "pharmacist":
        codes.append("invalid_pharmacist_role")
    if not registration_valid:
        codes.append("pharmacist_registration_invalid")
    if not pharmacist_store_uid or pharmacist_store_uid != order_store_uid:
        codes.append("pharmacist_store_mismatch")
    return RuleDecision("BLOCK", tuple(codes)) if codes else RuleDecision("ALLOW")


def evaluate_store_license(
    *,
    status: str | None,
    license_number: str | None,
    valid_from: date | None,
    valid_until: date | None,
    jurisdiction: str | None,
    dispatch_jurisdiction: str | None,
    today: date,
) -> RuleDecision:
    codes: list[str] = []
    if status != "active":
        codes.append("store_license_not_active")
    if not license_number:
        codes.append("store_license_number_missing")
    if valid_from is None or valid_until is None or valid_from > today or valid_until < today:
        codes.append("store_license_expired_or_malformed")
    if not jurisdiction or jurisdiction != dispatch_jurisdiction:
        codes.append("store_license_jurisdiction_mismatch")
    return RuleDecision("BLOCK", tuple(codes)) if codes else RuleDecision("ALLOW")


def evaluate_batch(
    *,
    expiry: date | None,
    recalled: bool | None,
    on_hand: int | None,
    reserved: int = 0,
    requested: int = 0,
    minimum_days_to_expiry: int = 90,
    today: date,
) -> RuleDecision:
    codes: list[str] = []
    if expiry is None or (expiry - today).days < minimum_days_to_expiry:
        codes.append("batch_expiry_invalid")
    if recalled is not True:
        if recalled is not False:
            codes.append("recall_status_unknown")
    else:
        codes.append("batch_recalled")
    if on_hand is None or on_hand < 0:
        codes.append("batch_quantity_unknown")
    elif requested <= 0:
        codes.append("allocation_quantity_invalid")
    elif reserved < 0 or reserved > on_hand:
        codes.append("batch_reservation_invalid")
    elif requested > on_hand - reserved:
        codes.append("batch_insufficient")
    if codes:
        return RuleDecision("BLOCK", tuple(dict.fromkeys(codes)))
    return RuleDecision("ALLOW")


def append_h1_entry(entries: Iterable[dict[str, object]], entry: dict[str, object]) -> tuple[dict[str, object], ...]:
    existing = tuple(entries)
    entry_id = entry.get("entry_id")
    if not isinstance(entry_id, str) or not entry_id:
        raise ValueError("H1 entry ID is required.")
    if any(row.get("entry_id") == entry_id for row in existing):
        raise ValueError("H1 entry IDs are immutable and may not be reused.")
    if entry.get("mock_only") is not True:
        raise ValueError("Only synthetic H1 entries may be appended.")
    if entry.get("pharmacist_check_status") != "approved":
        raise ValueError("An approved synthetic pharmacist check is required.")
    if not isinstance(entry.get("quantity"), int) or entry["quantity"] <= 0:
        raise ValueError("H1 quantity must be a positive integer.")
    if not isinstance(entry.get("prescription_id"), str) or not entry["prescription_id"]:
        raise ValueError("H1 prescription ID is required.")
    return (*existing, dict(entry))
