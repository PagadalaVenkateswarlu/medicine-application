import json

import pytest
from fastapi import HTTPException

from app.api.generics_and_teleconsult import _jan_aushadhi_prices
from app.services.lab_report_parser import parse_biomarker_lines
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
