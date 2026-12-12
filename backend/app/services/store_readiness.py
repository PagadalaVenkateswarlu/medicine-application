from __future__ import annotations

from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.medicine_safety import normalize_expiry_date


def _license_expiry_status(value: object, today: date) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    try:
        expiry = date.fromisoformat(value.strip())
    except ValueError:
        try:
            expiry = date.fromisoformat(normalize_expiry_date(value))
        except ValueError:
            return False
    return expiry >= today


def evaluate_store_readiness(
    db: Session,
    store_id: str,
) -> dict[str, object]:
    catalog_counts = db.execute(
        text(
            """
            SELECT COUNT(*) AS total,
                   COUNT(*) FILTER (
                       WHERE NULLIF(TRIM(name), '') IS NOT NULL
                         AND NULLIF(TRIM(generic), '') IS NOT NULL
                         AND NULLIF(TRIM(strength), '') IS NOT NULL
                         AND NULLIF(TRIM(dosage_form), '') IS NOT NULL
                   ) AS complete
            FROM medicines
            WHERE owner_id = :store_id
            """
        ),
        {"store_id": store_id},
    ).mappings().one()
    collection = db.execute(
        text(
            """
            SELECT payload
            FROM workspace_collections
            WHERE owner_id = :store_id AND collection = 'store_compliance'
            """
        ),
        {"store_id": store_id},
    ).first()
    compliance_value = collection[0] if collection is not None else None
    if isinstance(compliance_value, dict):
        compliance = compliance_value
    elif isinstance(compliance_value, list):
        compliance = next(
            (item for item in compliance_value if isinstance(item, dict)),
            {},
        )
    else:
        compliance = {}
    form20 = compliance.get("form20") if isinstance(compliance.get("form20"), dict) else {}
    form21 = compliance.get("form21") if isinstance(compliance.get("form21"), dict) else {}
    today = date.today()
    form20_ready = bool(form20.get("license_number")) and _license_expiry_status(
        form20.get("expires_on"), today
    )
    form21_ready = bool(form21.get("license_number")) and _license_expiry_status(
        form21.get("expires_on"), today
    )
    cold_chain_recorded = isinstance(compliance.get("cold_chain_capable"), bool)
    catalog_total = int(catalog_counts["total"])
    complete_count = int(catalog_counts["complete"])
    catalog_ratio = complete_count / catalog_total if catalog_total else 0
    score = (
        (30 if form20_ready else 0)
        + (30 if form21_ready else 0)
        + (15 if cold_chain_recorded else 0)
        + round(25 * catalog_ratio)
    )
    return {
        "store_id": store_id,
        "score": score,
        "status": "metadata_complete_requires_independent_review" if score == 100 else "onboarding_incomplete",
        "checks": {
            "form_20_metadata_present_and_unexpired": form20_ready,
            "form_21_metadata_present_and_unexpired": form21_ready,
            "cold_chain_flag_recorded": cold_chain_recorded,
            "catalog_complete_skus": complete_count,
            "catalog_total_skus": catalog_total,
            "catalog_completeness_percent": round(100 * catalog_ratio, 1),
        },
        "warnings": [
            "Store-entered licence metadata is not independently verified.",
            "This score is an onboarding checklist, not a licence, regulatory clearance, or go-live authorization.",
        ],
    }
