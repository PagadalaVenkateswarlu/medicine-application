from __future__ import annotations

import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.medicine_safety import normalize_expiry_date


_BATCH_PATTERN = re.compile(
    r"\b(?:BATCH(?:\s*(?:NO|NUMBER))?|B\.?\s*NO)\s*[:#-]?\s*"
    r"([A-Z0-9][A-Z0-9/-]{0,39})",
    re.IGNORECASE,
)
_EXPIRY_PATTERN = re.compile(
    r"\bEXP(?:IRY)?(?:\s*DATE)?\s*[:#-]?\s*"
    r"((?:0?[1-9]|1[0-2])[/.-]\d{4}|\d{4}[-/]\d{2}(?:[-/]\d{2})?)",
    re.IGNORECASE,
)
_QUANTITY_PATTERN = re.compile(
    r"\b(?:QTY|QUANTITY|UNITS?)\s*[:=#-]?\s*(\d{1,8})\b",
    re.IGNORECASE,
)
_MRP_PATTERN = re.compile(
    r"\bMRP\s*[:=₹]?\s*(?:INR\s*)?([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)
_RATE_PATTERN = re.compile(
    r"\b(?:PURCHASE\s+RATE|RATE|COST)\s*[:=₹]?\s*(?:INR\s*)?"
    r"([\d,]+(?:\.\d{1,2})?)",
    re.IGNORECASE,
)


def _expiry_date(value: str) -> date:
    if re.fullmatch(r"\d{1,2}[/.-]\d{4}", value):
        month_text, year_text = re.split(r"[/.-]", value)
        month = int(month_text)
        if not 1 <= month <= 12:
            raise ValueError("Invalid invoice expiry month.")
        return date.fromisoformat(
            normalize_expiry_date(f"{month:02d}/{int(year_text):04d}")
        )
    if re.fullmatch(r"\d{4}[-/]\d{2}", value):
        year, month = (int(part) for part in re.split(r"[-/]", value))
        if not 1 <= month <= 12:
            raise ValueError("Invalid invoice expiry month.")
        return date.fromisoformat(normalize_expiry_date(f"{month:02d}/{year:04d}"))
    if re.fullmatch(r"\d{4}[-/]\d{2}[-/]\d{2}", value):
        return date.fromisoformat(value.replace("/", "-"))
    return date.fromisoformat(normalize_expiry_date(value))


def _decimal_capture(pattern: re.Pattern[str], line: str) -> Decimal | None:
    match = pattern.search(line)
    if match is None:
        return None
    try:
        value = Decimal(match.group(1).replace(",", ""))
    except InvalidOperation:
        return None
    if not value.is_finite() or value < 0:
        return None
    return value.quantize(Decimal("0.01"))


def parse_supplier_invoice_text(text: str) -> list[dict[str, object]]:
    """Extract clearly labeled batch fields as review-only OCR candidates."""
    candidates: list[dict[str, object]] = []
    for line_number, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        batch_match = _BATCH_PATTERN.search(line)
        expiry_match = _EXPIRY_PATTERN.search(line)
        quantity_match = _QUANTITY_PATTERN.search(line)
        mrp = _decimal_capture(_MRP_PATTERN, line)
        purchase_rate = _decimal_capture(_RATE_PATTERN, line)
        if not all((batch_match, expiry_match, quantity_match, mrp is not None, purchase_rate is not None)):
            continue
        try:
            expiry = _expiry_date(expiry_match.group(1))
        except ValueError:
            continue
        description = line[: batch_match.start()].strip(" :-|")[:160] or None
        candidates.append(
            {
                "line_number": line_number,
                "medicine_description": description,
                "batch_number": batch_match.group(1).strip(),
                "expiry_date": expiry.isoformat(),
                "quantity": int(quantity_match.group(1)),
                "mrp_per_strip": format(mrp, ".2f"),
                "purchase_rate_per_strip": format(purchase_rate, ".2f"),
                "requires_manual_confirmation": True,
            }
        )
    return candidates[:100]
