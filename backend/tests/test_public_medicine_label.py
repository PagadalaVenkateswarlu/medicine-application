from types import SimpleNamespace
from unittest.mock import patch

from app.api.generics_and_teleconsult import generic_alternatives


class EmptyRows:
    def all(self):
        return []


class PublicMedicineDb:
    def __init__(self, source):
        self.source = source

    def scalar(self, _query):
        return self.source

    def execute(self, _query):
        return EmptyRows()


def test_generic_alternatives_returns_only_reviewed_source_label_information():
    source = SimpleNamespace(
        id=42,
        name="Example Medicine",
        strength="10 mg",
        dosage_form="tablet",
        generic="Example ingredient",
        label_information={
            "uses": "Label use text",
            "precautions": "Label precautions",
            "side_effects": "Label side effects",
            "source_title": "Manufacturer insert",
            "source_url": "https://manufacturer.example/insert.pdf",
            "reviewed_at": "2026-12-05T00:00:00+00:00",
            "reviewer_name": "Private reviewer",
        },
    )

    with (
        patch("app.api.generics_and_teleconsult.require_feature"),
        patch("app.api.generics_and_teleconsult._jan_aushadhi_prices", return_value=[]),
    ):
        response = generic_alternatives(q="Example Medicine", db=PublicMedicineDb(source))

    assert response["source_medicine"]["name"] == source.name
    assert response["source_medicine"]["label_information"]["uses"] == "Label use text"
    assert "reviewer_name" not in response["source_medicine"]["label_information"]
