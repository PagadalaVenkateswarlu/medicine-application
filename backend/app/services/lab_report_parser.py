"""Local-only extraction of simple tabular values from text-based PDF reports."""

from __future__ import annotations

import re
from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import PdfReadError


class LabReportParseError(ValueError):
    pass


_RESULT_LINE = re.compile(
    r"^\s*([A-Za-z][A-Za-z0-9 /()._-]{1,59}?)\s{1,}"
    r"([<>]?\s*\d+(?:[.,]\d+)?)\s*"
    r"([A-Za-z/%µμ^0-9.-]{0,16})\s*$"
)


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
