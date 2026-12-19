import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.api.generics_and_teleconsult import _jan_aushadhi_prices
from app.api.orders_and_shipments import (
    _distance_km,
    _simulated_telemetry,
    _synthetic_drop_coordinates,
)
from app.api.longitudinal_health import _synthetic_trend_fixture_for_test_user
from app.api.store_analytics import build_demand_forecast, build_inventory_velocity
from app.jobs import cdsco_sync
from app.jobs.erasure_worker import (
    ErasureExecutionConfigurationError,
    execute_dpdp_erasure,
)
from app.services.lab_report_parser import normalize_biomarkers, parse_biomarker_lines
from app.services.logistics_router import (
    distance_km,
    group_by_store,
    synthetic_delivery_quote,
)
from app.services.provider_adapters import (
    ProviderUnavailable,
    adapter_mode,
    post_provider_json,
)


def test_group_by_store_preserves_items_and_separates_tenants():
    rows = [
        {"store_id": "store-a", "medicine": 1},
        {"store_id": "store-b", "medicine": 2},
        {"store_id": "store-a", "medicine": 3},
    ]

    grouped = group_by_store(rows, lambda row: row["store_id"])

    assert [row["medicine"] for row in grouped["store-a"]] == [1, 3]
    assert [row["medicine"] for row in grouped["store-b"]] == [2]


def test_synthetic_delivery_quote_is_non_binding_and_refuses_cold_chain():
    origin = (19.076, 72.8777)
    nearby = (19.1, 72.88)

    quote = synthetic_delivery_quote("local", origin, nearby, False)

    assert quote["mode"] == "synthetic_preview"
    assert quote["booking_created"] is False
    assert quote["is_non_binding"] is True
    assert distance_km(origin, nearby) < 10
    with pytest.raises(ValueError, match="Cold-chain"):
        synthetic_delivery_quote("pan_india", origin, nearby, True)


def test_lab_parser_extracts_values_without_interpreting_them():
    rows = parse_biomarker_lines(
        "Hemoglobin    12.5 g/dL\n"
        "Glucose       98 mg/dL\n"
        "Hemoglobin    12.5 g/dL\n"
        "Doctor note: please discuss with clinician\n"
    )

    assert rows == [
        {"name": "Hemoglobin", "value": "12.5", "unit": "g/dL"},
        {"name": "Glucose", "value": "98", "unit": "mg/dL"},
    ]


def test_lab_parser_keeps_egfr_only_with_supported_units():
    biomarkers = normalize_biomarkers(
        [
            {"name": "eGFR", "value": "99", "unit": "mg/dL"},
            {"name": "eGFR", "value": "34", "unit": "mL/min/1.73 m²"},
        ]
    )

    assert biomarkers == {"egfr": {"value": 34.0, "unit": "mL/min/1.73 m²"}}


def test_checkout_safety_uses_latest_encrypted_egfr(monkeypatch):
    class FakeDb:
        def __init__(self):
            self.statements = []

        def execute(self, statement, params=None):
            sql = str(statement)
            self.statements.append(sql)
            if "SELECT values_enc" in sql:
                return SimpleNamespace(first=lambda: ("encrypted",))
            if "SELECT DISTINCT medicine_name" in sql:
                return SimpleNamespace(fetchall=lambda: [])
            if "FROM renal_dosing_rules" in sql:
                return SimpleNamespace(
                    fetchall=lambda: [
                        SimpleNamespace(
                            salt_name="example",
                            egfr_cutoff=45,
                            adjustment_note="pharmacist review",
                        )
                    ]
                )
            raise AssertionError(f"Unexpected query: {sql}")

    monkeypatch.setattr(
        cdsco_sync.field_encryptor,
        "decrypt_field",
        lambda _value: json.dumps(
            {"egfr": {"value": 34, "unit": "mL/min/1.73 m2"}}
        ),
    )
    db = FakeDb()

    result = cdsco_sync.evaluate_checkout_safety(db, "patient-1", ["example"], None)

    assert result["requires_pharmacist_review"] is True
    assert result["alerts"][0]["type"] == "RENAL_DOSE_FLAG"
    assert any("SELECT values_enc" in sql for sql in db.statements)


def test_forecast_uses_recorded_demand_only_and_unreserved_stock():
    forecasts = build_demand_forecast(
        [
            {"id": 1, "name": "Low stock", "stock": 5, "reserved_qty": 2},
            {"id": 2, "name": "Plenty", "stock": 20, "reserved_qty": 0},
        ],
        units_sold={1: 3},
        history_days=3,
    )

    assert forecasts == [
        {
            "sku_id": 1,
            "medicine_name": "Low stock",
            "current_stock": 3,
            "daily_burn_rate": 1.0,
            "days_until_stockout": 3.0,
            "suggested_reorder_qty": 4,
            "synthetic_baseline": False,
        }
    ]
    assert build_demand_forecast(
        [{"id": 3, "name": "No recorded demand", "stock": 3, "reserved_qty": 0}],
        units_sold={},
        history_days=3,
    ) == []


def test_synthetic_health_trend_is_restricted_to_synthetic_test_environments(monkeypatch):
    now = datetime.now(timezone.utc)
    user = SimpleNamespace(uid="synthetic-test-user")
    monkeypatch.setenv("APP_ENV", "production")

    assert _synthetic_trend_fixture_for_test_user(now, 0, user) == []

    monkeypatch.setenv("APP_ENV", "development")
    assert len(_synthetic_trend_fixture_for_test_user(now, 0, user)) == 2
    assert _synthetic_trend_fixture_for_test_user(now, 2, user) == []


def test_inventory_velocity_uses_recorded_sales_and_marks_short_history_unclassified():
    rows = build_inventory_velocity(
        [
            {"id": 1, "name": "Fast mover", "available_stock": 10},
            {"id": 2, "name": "Slow mover", "available_stock": 60},
            {"id": 3, "name": "No movement", "available_stock": 12},
            {"id": 4, "name": "New SKU", "available_stock": 5},
        ],
        units_sold={1: 30, 2: 30},
        purchase_rates={1: 4.5, 2: 10, 3: 7},
        observation_days=30,
        store_age_days=90,
    )
    by_id = {row["sku_id"]: row for row in rows}

    assert by_id[1]["classification"] == "fast"
    assert by_id[2]["classification"] == "slow"
    assert by_id[3]["classification"] == "dead"
    assert by_id[3]["estimated_stock_cost"] == 84

    short_history = build_inventory_velocity(
        [{"id": 4, "name": "New SKU", "available_stock": 5}],
        units_sold={},
        purchase_rates={},
        observation_days=5,
        store_age_days=5,
    )
    assert short_history[0]["classification"] == "unclassified"
    assert short_history[0]["estimated_stock_cost"] is None


def test_simulated_shipment_telemetry_interpolates_and_marks_cold_chain():
    now = datetime.now(timezone.utc)
    origin = (19.0, 72.0)
    destination = (19.1, 72.0)
    duration = max(600, min(5400, int(_distance_km(origin, destination) * 180)))
    shipment = SimpleNamespace(
        id="shipment-1",
        created_at=now - timedelta(seconds=duration / 2),
        pickup_latitude=origin[0],
        pickup_longitude=origin[1],
        drop_latitude=destination[0],
        drop_longitude=destination[1],
        cold_chain_required=True,
    )

    telemetry = _simulated_telemetry(shipment, now)

    assert telemetry["synthetic"] is True
    assert telemetry["latitude"] == pytest.approx(19.05, abs=0.001)
    assert telemetry["cold_chain_temp_c"] == 4.2
    assert telemetry["eta_minutes"] > 0


def test_synthetic_shipment_destination_does_not_accept_customer_coordinates():
    first = _synthetic_drop_coordinates(42, 19.0, 72.0)
    second = _synthetic_drop_coordinates(42, 19.0, 72.0)

    assert first == second
    assert first != (19.0, 72.0)


def test_erasure_dry_run_counts_and_appends_receipt_without_deleting(monkeypatch):
    class FakeResult:
        def __init__(self, value=None):
            self.value = value

        def mappings(self):
            return self

        def first(self):
            return self.value

        def scalar_one(self):
            return 2

        def scalar_one_or_none(self):
            return None

    class FakeDb:
        def __init__(self):
            self.statements = []
            self.receipt_params = None
            self.commits = 0

        def execute(self, statement, params=None):
            sql = str(statement)
            self.statements.append(sql)
            if "SELECT id, status, identity_disable_status" in sql:
                return FakeResult(
                    {
                        "id": "00000000-0000-0000-0000-000000000001",
                        "status": "pending_policy_review",
                        "identity_disable_status": "not_requested",
                    }
                )
            if "SELECT count(*)" in sql or "pg_advisory_xact_lock" in sql:
                return FakeResult()
            if "SELECT receipt_hash" in sql:
                return FakeResult()
            if "INSERT INTO privacy_request_log" in sql:
                self.receipt_params = params
                return FakeResult()
            if "set_config" in sql:
                return FakeResult()
            raise AssertionError(f"Unexpected SQL in dry-run: {sql}")

        def commit(self):
            self.commits += 1

    monkeypatch.setenv("ERASURE_EXECUTION_MODE", "dry_run")
    monkeypatch.setenv("APP_ENV", "test")
    db = FakeDb()

    result = execute_dpdp_erasure(db, "customer-1", dry_run=True)

    assert result["dry_run"] is True
    assert result["deleted"] is False
    assert sum(result["itemized_counts"].values()) == 18
    assert db.commits == 1
    assert db.receipt_params["records_anonymized"] == 0
    assert not any(sql.lstrip().startswith(("DELETE", "UPDATE")) for sql in db.statements)


def test_erasure_enforcement_fails_closed_when_mode_is_dry_run(monkeypatch):
    monkeypatch.setenv("ERASURE_EXECUTION_MODE", "dry_run")

    with pytest.raises(ErasureExecutionConfigurationError, match="Destructive erasure is disabled"):
        execute_dpdp_erasure(None, "customer-1", dry_run=False)


def test_jan_aushadhi_index_requires_exact_match_and_finite_price(tmp_path, monkeypatch):
    index = tmp_path / "jan-aushadhi.json"
    index.write_text(
        json.dumps(
            [
                {
                    "generic": "Metformin",
                    "strength": "500 mg",
                    "dosage_form": "tablet",
                    "name": "Matched tablet",
                    "price_inr": 8.5,
                },
                {
                    "generic": "Metformin",
                    "strength": "850 mg",
                    "dosage_form": "tablet",
                    "name": "Wrong strength",
                    "price_inr": 7,
                },
                {
                    "generic": "Metformin",
                    "strength": "500 mg",
                    "dosage_form": "tablet",
                    "name": "Invalid price",
                    "price_inr": float("inf"),
                },
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("JAN_AUSADHI_PRICE_INDEX_FILE", str(index))

    result = _jan_aushadhi_prices("metformin", "500 mg", "Tablet")

    assert result == [
        {
            "name": "Matched tablet",
            "price_inr": 8.5,
            "source": "configured Jan Aushadhi price index",
        }
    ]


def test_provider_modes_fail_closed_outside_development(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("MARKET_PARITY_LAB_MODE", raising=False)
    assert adapter_mode("lab") == "disabled"

    monkeypatch.setenv("MARKET_PARITY_LAB_MODE", "mystery")
    with pytest.raises(ProviderUnavailable, match="must be"):
        adapter_mode("lab")


def test_provider_endpoint_requires_https_before_network_access(monkeypatch):
    monkeypatch.setenv("LAB_PROVIDER_URL", "http://provider.example/bookings")
    monkeypatch.setenv("LAB_PROVIDER_TOKEN_FILE", "/not/read/because-endpoint-is-invalid")

    with pytest.raises(ProviderUnavailable, match="HTTPS"):
        post_provider_json("lab", {"test_codes": ["synthetic"]})


def test_invalid_jan_aushadhi_index_fails_explicitly(tmp_path, monkeypatch):
    index = tmp_path / "invalid.json"
    index.write_text("{", encoding="utf-8")
    monkeypatch.setenv("JAN_AUSADHI_PRICE_INDEX_FILE", str(index))

    with pytest.raises(HTTPException) as error:
        _jan_aushadhi_prices("test", "1 mg", "tablet")

    assert error.value.status_code == 503
