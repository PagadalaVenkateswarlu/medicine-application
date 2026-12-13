from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.api.anti_counterfeit import (
    _expiry_is_valid,
    gs1_gtin_check_digit_valid,
    parse_gs1_data_matrix,
)
from app.api.caregiver import _weekly_reminder_completion
from app.api.dose_scheduler import build_candidate_schedule
from app.api.home_vitals import (
    DeviceReadingInput,
    emergency_thresholds,
    synthetic_device_reading,
)
from app.api.insurance_claims import _fixture_items, evaluate_synthetic_policy
from app.api.store_compliance_audit import (
    build_h1_register_rows,
    build_near_expiry_actions,
)


def test_gs1_check_digit_and_data_matrix_fields():
    assert gs1_gtin_check_digit_valid("09506000134352")
    assert not gs1_gtin_check_digit_valid("09506000134353")
    fields = parse_gs1_data_matrix(
        "]d201095060001343521726123110LOT-123\x1d21SER-9"
    )
    assert fields == {
        "gtin": "09506000134352",
        "expiry_date": "261231",
        "batch_number": "LOT-123",
        "serial_number": "SER-9",
    }
    assert _expiry_is_valid("261231")
    assert not _expiry_is_valid("261332")


def test_dose_preview_keeps_unverified_regimens_for_pharmacist():
    result = build_candidate_schedule(
        [
            {"id": 1, "medicine_name": "Levothyroxine", "strength": "50 mcg"},
            {"id": 2, "medicine_name": "Calcium supplement"},
            {"id": 3, "medicine_name": "Ferrous sulfate"},
            {"id": 4, "medicine_name": "Metronidazole"},
            {"id": 5, "medicine_name": "Insulin"},
        ]
    )

    slots = {item["key"]: item for item in result["schedule"]}
    assert slots["empty_stomach"]["time"] == "6:30 AM"
    assert slots["empty_stomach"]["medicines"][0]["cabinet_item_id"] == 1
    assert slots["post_lunch"]["medicines"][0]["cabinet_item_id"] == 3
    assert slots["bedtime"]["medicines"][0]["cabinet_item_id"] == 2
    assert len(result["requires_pharmacist_confirmation"]) == 2
    assert result["dose_or_frequency_changed"] is False
    assert any("60 minutes" in note for note in result["spacing_and_lifestyle_notes"])
    assert any("8.5 hours" in note for note in result["spacing_and_lifestyle_notes"])


def test_supplement_windows_separate_calcium_and_iron_without_levothyroxine():
    result = build_candidate_schedule(
        [
            {"id": 1, "medicine_name": "Calcium supplement"},
            {"id": 2, "medicine_name": "Ferrous sulfate"},
        ]
    )
    slots = {item["key"]: item for item in result["schedule"]}
    assert slots["post_breakfast"]["medicines"][0]["cabinet_item_id"] == 1
    assert slots["post_lunch"]["medicines"][0]["cabinet_item_id"] == 2
    assert any("4.5 hours" in note for note in result["spacing_and_lifestyle_notes"])


def test_home_vitals_validates_device_fields_and_emergency_thresholds():
    with pytest.raises(ValidationError):
        DeviceReadingInput(device_type="glucometer", blood_glucose_mg_dl=70)
    sample = synthetic_device_reading("bp_monitor")
    assert sample == {
        "systolic_mmhg": 118,
        "diastolic_mmhg": 76,
        "pulse_bpm": 72,
    }
    assert emergency_thresholds(
        {
            "systolic_mmhg": 180,
            "diastolic_mmhg": 120,
            "spo2_pct": 89,
            "blood_glucose_mg_dl": 54,
        }
    ) == [
        "systolic_mmhg",
        "diastolic_mmhg",
        "spo2_pct",
        "blood_glucose_mg_dl",
    ]
    assert emergency_thresholds({"systolic_mmhg": 179, "spo2_pct": 90}) == []


def test_insurance_rules_are_estimates_and_unknown_price_is_not_zero_cost():
    items = _fixture_items(["Metformin", "Unknown salt"], ["HBA1C"])
    result = evaluate_synthetic_policy("STAR_HEALTH", items)
    assert result["estimation_complete"] is False
    assert result["covered_amount_inr"] is None
    assert result["out_of_pocket_inr"] is None
    assert result["items"][1]["amount_known"] is False

    pmjay = evaluate_synthetic_policy(
        "PMJAY", _fixture_items(["Metformin"], [])
    )
    assert pmjay["items"][0]["payable_under_synthetic_rules"] is False
    assert pmjay["covered_amount_inr"] == "0.00"


def test_h1_register_marks_missing_statutory_source_fields():
    rows = build_h1_register_rows(
        [
            {
                "id": 23,
                "status": "confirmed",
                "items": [
                    {
                        "name": "DEMO H1 medicine",
                        "quantity": 2,
                        "schedule": "H1",
                    },
                    {"name": "Unclassified medicine", "quantity": 1},
                ],
            }
        ]
    )
    assert len(rows) == 1
    assert rows[0]["patient_reference"] == "H1-ORDER-23"
    assert rows[0]["record_status"] == "INCOMPLETE_SOURCE_DATA"
    assert "prescriber_registration_number" in rows[0]["missing_fields"]


def test_near_expiry_flags_respect_90_and_180_day_windows():
    today = date(2026, 12, 12)
    rows = build_near_expiry_actions(
        [
            {
                "id": 1,
                "name": "Near expiry",
                "expiry": (today + timedelta(days=90)).isoformat(),
                "stock": 10,
                "reserved_qty": 2,
            },
            {
                "id": 2,
                "name": "Review window",
                "expiry": (today + timedelta(days=180)).isoformat(),
                "stock": 3,
                "reserved_qty": 0,
            },
        ],
        today,
    )
    assert rows[0]["actions"] == [
        "EXPIRING_SOON_RETURN_TO_DISTRIBUTOR",
        "DO_NOT_DISPATCH_ONLINE",
    ]
    assert rows[0]["available_quantity"] == 8
    assert rows[1]["actions"] == ["DO_NOT_DISPATCH_ONLINE"]


def test_near_expiry_uses_exact_batch_expiry_before_sku_expiry():
    today = date(2026, 12, 12)
    rows = build_near_expiry_actions(
        [
            {
                "id": 9,
                "name": "Batch-tracked medicine",
                "expiry": (today + timedelta(days=365)).isoformat(),
                "batch_number": "LOT-ABC123",
                "batch_expiry_date": today + timedelta(days=45),
                "stock": 12,
                "reserved_qty": 2,
            }
        ],
        today,
    )
    assert len(rows) == 1
    assert rows[0]["batch_number"] == "LOT-ABC123"
    assert rows[0]["expiry_date"] == (today + timedelta(days=45)).isoformat()
    assert rows[0]["batch_tracking_available"] is True


def test_caregiver_digest_uses_repeated_evening_log_gaps(monkeypatch):
    class FakeRows:
        def __init__(self, rows):
            self.rows = rows

        def mappings(self):
            return self

        def all(self):
            return self.rows

    class FakeDb:
        def execute(self, statement, params=None):
            if "FROM medication_reminders" in str(statement):
                return FakeRows(
                    [
                        {
                            "id": 1,
                            "created_at": datetime(2026, 11, 1, tzinfo=timezone.utc),
                            "period": "night",
                            "scheduled_time": "20:30",
                        }
                    ]
                )
            if "FROM medication_dose_logs" in str(statement):
                today = date(2026, 12, 12)
                return FakeRows(
                    [
                        {
                            "reminder_id": 1,
                            "taken_at": datetime.combine(
                                today - timedelta(days=offset),
                                time(20, 30),
                                timezone.utc,
                            ),
                        }
                        for offset in range(4, 15)
                    ]
                )
            raise AssertionError(f"Unexpected query: {statement}")

    monkeypatch.setattr("app.api.caregiver.feature_enabled", lambda _name: True)
    adherence, digest = _weekly_reminder_completion(
        FakeDb(), "patient-uid", date(2026, 12, 12)
    )
    assert adherence is not None
    assert digest is not None
    assert digest["priority"] == "HIGH"
    assert digest["consecutive_evening_gaps"] == 3
