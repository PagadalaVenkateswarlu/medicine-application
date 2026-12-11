import unittest
from datetime import date

from app.p1_safety import (
    append_h1_entry,
    evaluate_batch,
    evaluate_dispatch,
    evaluate_mrp,
    evaluate_prescription,
    evaluate_remaining_quantity,
    evaluate_schedule,
    evaluate_store_license,
    rupees_to_paise,
)


class P1SafetyTests(unittest.TestCase):
    today = date(2026, 12, 11)

    def test_schedule_x_ndps_never_sellable(self):
        for schedule in ("X", "NDPS", " x ", " ndps "):
            with self.subTest(schedule=schedule):
                self.assertEqual(evaluate_schedule(schedule).outcome, "BLOCK")
        self.assertEqual(evaluate_schedule("OTC").outcome, "ALLOW")
        self.assertEqual(evaluate_schedule(None).outcome, "BLOCK")
        self.assertEqual(evaluate_schedule("OTC", source_is_mock=False).outcome, "BLOCK")

    def test_prescription_required_needs_verified_current_patient_rx(self):
        self.assertEqual(evaluate_prescription(
            prescription_status=None,
            expires_on=date(2027, 1, 1),
            patient_uid="patient-1",
            order_patient_uid="patient-1",
            prescribed_quantity=10,
            today=self.today,
        ).outcome, "BLOCK")
        self.assertEqual(evaluate_prescription(
            prescription_status="submitted",
            expires_on=date(2027, 1, 1),
            patient_uid="patient-1",
            order_patient_uid="patient-1",
            prescribed_quantity=10,
            today=self.today,
        ).outcome, "REQUIRE")
        self.assertEqual(evaluate_prescription(
            prescription_status="reviewed",
            expires_on=self.today,
            patient_uid="patient-1",
            order_patient_uid="patient-1",
            prescribed_quantity=10,
            today=self.today,
        ).outcome, "ALLOW")

    def test_total_dispensed_never_exceeds_rx_quantity(self):
        self.assertEqual(evaluate_remaining_quantity(10, 7, 3).outcome, "ALLOW")
        self.assertEqual(evaluate_remaining_quantity(10, 8, 3).outcome, "BLOCK")
        self.assertEqual(evaluate_remaining_quantity(10, 10, 1).outcome, "BLOCK")

    def test_order_pricing_uses_integer_paise_and_cannot_exceed_mrp(self):
        self.assertEqual(rupees_to_paise("12.34"), 1234)
        self.assertIsNone(rupees_to_paise("12.345"))
        self.assertEqual(evaluate_mrp(1234, 1234).outcome, "ALLOW")
        self.assertEqual(evaluate_mrp(1235, 1234).outcome, "BLOCK")

    def test_dispatch_requires_approved_store_pharmacist_and_registration(self):
        valid = dict(
            pharmacist_check_status="approved",
            pharmacist_role="pharmacist",
            pharmacist_store_uid="store-1",
            order_store_uid="store-1",
            registration_valid=True,
        )
        self.assertEqual(evaluate_dispatch(**valid).outcome, "ALLOW")
        self.assertEqual(evaluate_dispatch(**(valid | {"registration_valid": False})).outcome, "BLOCK")
        self.assertEqual(evaluate_dispatch(**(valid | {"pharmacist_store_uid": "store-2"})).outcome, "BLOCK")

    def test_dispatch_requires_active_unexpired_store_license(self):
        valid = dict(
            status="active",
            license_number="AP-MOCK-123",
            valid_from=date(2026, 1, 1),
            valid_until=date(2027, 1, 1),
            jurisdiction="IN-AP",
            dispatch_jurisdiction="IN-AP",
            today=self.today,
        )
        self.assertEqual(evaluate_store_license(**valid).outcome, "ALLOW")
        self.assertEqual(evaluate_store_license(**(valid | {"status": "suspended"})).outcome, "BLOCK")
        self.assertEqual(evaluate_store_license(**(valid | {"dispatch_jurisdiction": "IN-TN"})).outcome, "BLOCK")

    def test_expired_recalled_or_short_shelf_batches_never_allocate(self):
        valid = dict(expiry=date(2027, 4, 1), recalled=False, on_hand=10, reserved=2, requested=3, today=self.today)
        self.assertEqual(evaluate_batch(**valid).outcome, "ALLOW")
        self.assertEqual(evaluate_batch(**(valid | {"recalled": True})).outcome, "BLOCK")
        self.assertEqual(evaluate_batch(**(valid | {"expiry": date(2027, 1, 1)})).outcome, "BLOCK")
        self.assertEqual(evaluate_batch(**(valid | {"requested": 9})).outcome, "BLOCK")
        self.assertEqual(evaluate_batch(**(valid | {"recalled": None})).outcome, "BLOCK")

    def test_h1_register_is_append_only_and_requires_mock_approved_check(self):
        entry = {
            "entry_id": "MOCK-H1-1",
            "prescription_id": "MOCK-RX-1",
            "quantity": 2,
            "pharmacist_check_status": "approved",
            "mock_only": True,
        }
        entries = append_h1_entry([], entry)
        self.assertEqual(len(entries), 1)
        with self.assertRaises(ValueError):
            append_h1_entry(entries, entry)
        with self.assertRaises(ValueError):
            append_h1_entry(entries, entry | {"entry_id": "MOCK-H1-2", "mock_only": False})


if __name__ == "__main__":
    unittest.main()
