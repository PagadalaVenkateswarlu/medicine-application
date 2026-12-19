from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP


CENT = Decimal("0.01")
UNIT_RATE_QUANTUM = Decimal("0.000001")
SUPPORTED_GST_SLABS = frozenset(
    {Decimal("0"), Decimal("5"), Decimal("12"), Decimal("18")}
)


def calculate_inclusive_tax(
    gross_amount: Decimal,
    gst_slab: Decimal,
) -> tuple[Decimal, Decimal, Decimal]:
    """Return taxable value, CGST, and SGST from a GST-inclusive MRP amount."""
    if not gross_amount.is_finite() or gross_amount < 0:
        raise ValueError("gross_amount must be a finite non-negative amount.")
    if gst_slab not in SUPPORTED_GST_SLABS:
        raise ValueError("GST slab must be 0, 5, 12, or 18 percent.")
    if gst_slab == 0:
        return gross_amount.quantize(CENT), Decimal("0.00"), Decimal("0.00")

    tax_amount = (gross_amount * gst_slab / (Decimal("100") + gst_slab)).quantize(
        CENT,
        rounding=ROUND_HALF_UP,
    )
    cgst_amount = (tax_amount / 2).quantize(CENT, rounding=ROUND_HALF_UP)
    sgst_amount = tax_amount - cgst_amount
    taxable_amount = gross_amount.quantize(CENT, rounding=ROUND_HALF_UP) - tax_amount
    return taxable_amount, cgst_amount, sgst_amount


def loose_unit_rate(mrp_per_strip: Decimal, units_per_strip: int) -> Decimal:
    if not mrp_per_strip.is_finite() or mrp_per_strip < 0:
        raise ValueError("MRP must be a finite non-negative amount.")
    if not isinstance(units_per_strip, int) or isinstance(units_per_strip, bool) or units_per_strip <= 0:
        raise ValueError("units_per_strip must be a positive integer.")
    return (mrp_per_strip / units_per_strip).quantize(
        UNIT_RATE_QUANTUM,
        rounding=ROUND_HALF_UP,
    )


def round_gross_amount(value: Decimal) -> Decimal:
    if not value.is_finite() or value < 0:
        raise ValueError("gross amount must be a finite non-negative amount.")
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def format_money(value: Decimal) -> str:
    return format(value.quantize(CENT, rounding=ROUND_HALF_UP), ".2f")
