"""Local-only extraction of simple tabular values from text-based PDF reports."""

from __future__ import annotations

import math
import re
from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PdfReadError


class LabReportParseError(ValueError):
    pass


_RESULT_LINE = re.compile(
    r"^\s*([A-Za-z][A-Za-z0-9 /()._-]{1,59}?)\s{1,}"
    r"([<>]?\s*\d+(?:[.,]\d+)?)\s*"
    r"([A-Za-z/%µμ^0-9.\-\u00b2]{0,16})\s*$"
)
_BIOMARKER_ALIASES = {
    "egfr": {"egfr", "estimated gfr", "estimated glomerular filtration rate"},
    "creatinine": {"creatinine", "serum creatinine"},
    "hba1c": {"hba1c", "hba 1c", "glycated hemoglobin", "glycosylated hemoglobin"},
    "sgpt_alt": {"sgpt", "alt", "sgpt alt", "alanine aminotransferase"},
    "potassium": {"potassium", "serum potassium", "k+"},
}
_BIOMARKER_BOUNDS = {
    "egfr": (0.0, 250.0),
    "creatinine": (0.0, 2000.0),
    "hba1c": (0.0, 100.0),
    "sgpt_alt": (0.0, 10000.0),
    "potassium": (0.0, 30.0),
}


def extract_pdf_text(pdf_bytes: bytes) -> str:
    try:
        reader = PdfReader(BytesIO(pdf_bytes), strict=True)
        if len(reader.pages) > 20:
            raise LabReportParseError("The PDF may contain no more than 20 pages.")
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    except LabReportParseError:
        raise
    except (PdfReadError, ValueError, OSError) as error:
        raise LabReportParseError("The uploaded file is not a readable PDF.") from error


def parse_biomarker_lines(text: str) -> list[dict[str, str]]:
    results: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for line in text.splitlines():
        match = _RESULT_LINE.fullmatch(line)
        if match is None:
            continue
        name, value, unit = (part.strip() for part in match.groups())
        key = (name.casefold(), value.casefold())
        if key in seen:
            continue
        seen.add(key)
        results.append({"name": name, "value": value, "unit": unit})
        if len(results) >= 100:
            break
    return results


def normalize_biomarkers(rows: list[dict[str, str]]) -> dict[str, dict[str, float | str]]:
    aliases = {
        re.sub(r"[^a-z0-9+]", "", alias.casefold()): key
        for key, names in _BIOMARKER_ALIASES.items()
        for alias in names
    }
    biomarkers: dict[str, dict[str, float | str]] = {}
    for row in rows:
        normalized_name = re.sub(r"[^a-z0-9+]", "", row["name"].casefold())
        key = aliases.get(normalized_name)
        if key is None or key in biomarkers:
            continue
        unit = row["unit"].strip()
        if key == "egfr":
            normalized_unit = re.sub(
                r"[^a-z0-9]", "", unit.casefold().replace("\u00b2", "2")
            )
            if normalized_unit != "mlmin173m2":
                continue
        try:
            value = float(row["value"].replace(",", "."))
        except ValueError:
            continue
        minimum, maximum = _BIOMARKER_BOUNDS[key]
        if not math.isfinite(value) or not minimum <= value <= maximum:
            continue
        biomarkers[key] = {"value": value, "unit": unit}
    return biomarkers


def synthetic_biomarker_fixture() -> dict[str, dict[str, float | str]]:
    return {
        "egfr": {"value": 82.0, "unit": "mL/min/1.73 m2"},
        "creatinine": {"value": 0.9, "unit": "mg/dL"},
        "hba1c": {"value": 5.7, "unit": "%"},
        "sgpt_alt": {"value": 24.0, "unit": "U/L"},
        "potassium": {"value": 4.1, "unit": "mmol/L"},
    }
