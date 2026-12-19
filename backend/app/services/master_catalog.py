from __future__ import annotations

import csv
import json
import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from io import StringIO


_REQUIRED_COLUMNS = {
    "canonical_name",
    "brand_name",
    "generic_salt",
    "strength",
    "dosage_form",
    "hsn_code",
    "gst_slab",
    "schedule_type",
    "storage_type",
}
_GST_SLABS = {Decimal("0"), Decimal("5"), Decimal("12"), Decimal("18")}


@dataclass(frozen=True)
class MasterCatalogRow:
    catalog_key: str
    canonical_name: str
    brand_name: str
    generic_salt: str
    strength: str
    dosage_form: str
    hsn_code: str
    gst_slab: Decimal
    schedule_type: str
    source_name: str
    storage_type: str

    def payload(self) -> dict[str, str]:
        return {
            "canonical_name": self.canonical_name,
            "brand_name": self.brand_name,
            "generic_salt": self.generic_salt,
            "strength": self.strength,
            "dosage_form": self.dosage_form,
            "hsn_code": self.hsn_code,
            "gst_slab": format(self.gst_slab, ".2f"),
            "schedule_type": self.schedule_type,
            "source_name": self.source_name,
            "storage_type": self.storage_type,
        }


def _normalized_identity_part(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def catalog_identity_key(
    canonical_name: str,
    generic_salt: str,
    strength: str,
) -> str:
    parts = [
        _normalized_identity_part(canonical_name),
        _normalized_identity_part(generic_salt),
        _normalized_identity_part(strength),
    ]
    return json.dumps(parts, ensure_ascii=True, separators=(",", ":"))


def _required_text(row: dict[str, str | None], field: str, max_length: int) -> str:
    value = (row.get(field) or "").strip()
    if not value:
        raise ValueError(f"{field} is required.")
    if len(value) > max_length:
        raise ValueError(f"{field} may not exceed {max_length} characters.")
    return value


def _schedule_type(value: str) -> str:
    normalized = "".join(
        character
        for character in unicodedata.normalize("NFKC", value).upper()
        if character.isalnum()
    )
    if normalized in {"X", "SCHEDULEX"}:
        return "X"
    if normalized in {"H1", "SCHEDULEH1"}:
        return "H1"
    if normalized in {"H", "SCHEDULEH"}:
        return "H"
    if normalized in {"OTC", "OVERCOUNTER"}:
        return "OTC"
    if normalized in {"OTHER", "UNKNOWN", "UNSPECIFIED"}:
        return "UNKNOWN" if normalized in {"UNKNOWN", "UNSPECIFIED"} else "OTHER"
    raise ValueError("schedule_type must identify OTC, H, H1, X, OTHER, or UNKNOWN.")


def _parse_row(raw: dict[str, str | None], row_number: int) -> MasterCatalogRow:
    try:
        canonical_name = _required_text(raw, "canonical_name", 160)
        brand_name = _required_text(raw, "brand_name", 160)
        generic_salt = _required_text(raw, "generic_salt", 240)
        strength = _required_text(raw, "strength", 80)
        dosage_form = _required_text(raw, "dosage_form", 80)
        storage_type = _required_text(raw, "storage_type", 40)
        hsn_code = _required_text(raw, "hsn_code", 8)
        if not re.fullmatch(r"(?:\d{4}|\d{6}|\d{8})", hsn_code):
            raise ValueError("hsn_code must contain 4, 6, or 8 digits.")
        raw_gst = _required_text(raw, "gst_slab", 8)
        try:
            gst_slab = Decimal(raw_gst)
        except InvalidOperation as error:
            raise ValueError("gst_slab must be a decimal percentage.") from error
        if gst_slab not in _GST_SLABS:
            raise ValueError("gst_slab must be 0, 5, 12, or 18.")
        gst_slab = gst_slab.quantize(Decimal("0.01"))
        schedule_type = _schedule_type(_required_text(raw, "schedule_type", 32))
        source_name = (raw.get("source_name") or "owner_supplied_import").strip()
        if not source_name or len(source_name) > 120:
            raise ValueError("source_name must contain 1 to 120 characters.")
    except ValueError as error:
        raise ValueError(f"CSV row {row_number}: {error}") from error

    return MasterCatalogRow(
        catalog_key=catalog_identity_key(canonical_name, generic_salt, strength),
        canonical_name=canonical_name,
        brand_name=brand_name,
        generic_salt=generic_salt,
        strength=strength,
        dosage_form=dosage_form,
        hsn_code=hsn_code,
        gst_slab=gst_slab,
        schedule_type=schedule_type,
        source_name=source_name,
        storage_type=storage_type,
    )


def parse_master_catalog_csv(contents: str) -> tuple[MasterCatalogRow, ...]:
    reader = csv.DictReader(StringIO(contents))
    columns = set(reader.fieldnames or ())
    missing_columns = sorted(_REQUIRED_COLUMNS - columns)
    if missing_columns:
        raise ValueError(
            "CSV is missing required columns: " + ", ".join(missing_columns)
        )

    unique_rows: dict[str, MasterCatalogRow] = {}
    for row_number, raw in enumerate(reader, start=2):
        if not any((value or "").strip() for value in raw.values()):
            continue
        row = _parse_row(raw, row_number)
        existing = unique_rows.get(row.catalog_key)
        if existing is not None and existing != row:
            raise ValueError(
                f"CSV rows contain conflicting records for catalog key {row.catalog_key}."
            )
        unique_rows[row.catalog_key] = row
    return tuple(unique_rows.values())
