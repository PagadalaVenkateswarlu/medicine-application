from __future__ import annotations

import json
import os
import re
import uuid
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.core.kms_crypto import field_encryptor
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity
from app.models import OnlineOrder

router = APIRouter(prefix="/api/insurance", tags=["insurance pre-check"])
_POLICY_PROVIDERS = {"PMJAY", "STAR_HEALTH", "CORPORATE_OPD"}
_SALT_PRICE_FIXTURES = {
    "metformin": Decimal("50.00"),
    "paracetamol": Decimal("25.00"),
    "amoxicillin": Decimal("80.00"),
    "cetirizine": Decimal("30.00"),
}
_LAB_PRICE_FIXTURES = {
    "CBC": Decimal("250.00"),
    "HBA1C": Decimal("500.00"),
    "LFT": Decimal("400.00"),
    "KFT": Decimal("450.00"),
}
_NONPAYABLE_TERMS = (
    "consumable",
    "glove",
    "syringe",
    "delivery fee",
    "convenience fee",
    "registration fee",
)


class InsurancePrecheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    policy_provider: Literal["PMJAY", "STAR_HEALTH", "CORPORATE_OPD"]
    policy_number: str = Field(min_length=1, max_length=120)
    order_id: int | None = Field(default=None, gt=0)
    salt_names: list[str] = Field(default_factory=list, max_length=30)
    lab_test_codes: list[str] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def require_one_request_source(self) -> "InsurancePrecheckInput":
        if not self.policy_number.strip():
            raise ValueError("policy_number cannot be blank.")
        if self.order_id is not None and (self.salt_names or self.lab_test_codes):
            raise ValueError("Provide either an order_id or item codes, not both.")
        if self.order_id is None and not (self.salt_names or self.lab_test_codes):
            raise ValueError("Provide an order_id or at least one salt/test code.")
        if any(not item.strip() for item in self.salt_names + self.lab_test_codes):
            raise ValueError("Item codes cannot be blank.")
        return self


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _fixture_items(
    salt_names: list[str], lab_test_codes: list[str]
) -> list[dict[str, object]]:
    items: list[dict[str, object]] = []
    for salt in salt_names:
        normalized = re.sub(r"\s+", " ", salt).strip()
        items.append(
            {
                "name": normalized,
                "item_type": "medicine",
                "quantity": 1,
                "amount_inr": _SALT_PRICE_FIXTURES.get(
                    normalized.casefold()
                ),
            }
        )
    for code in lab_test_codes:
        normalized = code.strip().upper()
        items.append(
            {
                "name": normalized,
                "item_type": "lab",
                "quantity": 1,
                "amount_inr": _LAB_PRICE_FIXTURES.get(normalized),
            }
        )
    return items


def _order_items(order: OnlineOrder) -> list[dict[str, object]]:
    if not isinstance(order.items, list):
        raise HTTPException(status_code=409, detail="The order item list is unavailable.")
    items: list[dict[str, object]] = []
    for source in order.items:
        if not isinstance(source, dict):
            continue
        name = str(source.get("name") or source.get("medicine_name") or "").strip()
        if not name:
            continue
        try:
            quantity = int(source.get("quantity", 1))
            amount_value = source.get("line_total", source.get("unit_price"))
            amount = Decimal(str(amount_value)) if amount_value is not None else None
            if amount is not None and "line_total" not in source:
                amount *= quantity
        except (InvalidOperation, TypeError, ValueError):
            amount = None
            quantity = 1
        if amount is not None and (not amount.is_finite() or amount <= 0):
            amount = None
        items.append(
            {
                "name": name,
                "item_type": str(source.get("item_type") or "medicine"),
                "quantity": max(1, quantity),
                "amount_inr": (
                    _money(max(Decimal("0"), amount)) if amount is not None else None
                ),
            }
        )
    return items


def evaluate_synthetic_policy(
    policy_provider: str, items: list[dict[str, object]]
) -> dict[str, object]:
    if policy_provider not in _POLICY_PROVIDERS:
        raise ValueError("Unsupported policy provider.")

    assessed: list[dict[str, object]] = []
    total = Decimal("0.00")
    covered = Decimal("0.00")
    all_amounts_known = True
    for item in items:
        name = str(item.get("name") or "Unspecified item")
        kind = str(item.get("item_type") or "medicine").casefold()
        raw_amount = item.get("amount_inr")
        try:
            amount = (
                _money(Decimal(str(raw_amount))) if raw_amount is not None else None
            )
        except (InvalidOperation, TypeError, ValueError):
            amount = None
        if amount is not None and (not amount.is_finite() or amount <= 0):
            amount = None
        if amount is None:
            all_amounts_known = False
        else:
            total += amount
        normalized_name = name.casefold()
        is_consumable = kind == "consumable" or any(
            term in normalized_name for term in _NONPAYABLE_TERMS
        )
        known_formulary_item = (
            normalized_name in _SALT_PRICE_FIXTURES
            or name.upper() in _LAB_PRICE_FIXTURES
        )
        if policy_provider == "PMJAY":
            is_payable = False
            reason = "The synthetic PM-JAY OPD rule does not establish outpatient eligibility."
            rate = Decimal("0.00")
        elif is_consumable:
            is_payable = False
            reason = "This item is classified as a non-payable consumable in the synthetic rule set."
            rate = Decimal("0.00")
        elif not known_formulary_item or amount is None or amount <= 0:
            is_payable = False
            reason = "No synthetic formulary or price fixture matched this item."
            rate = Decimal("0.00")
        else:
            is_payable = True
            rate = Decimal("0.70") if policy_provider == "STAR_HEALTH" else Decimal("0.80")
            reason = "Synthetic OPD formulary match; insurer eligibility is not verified."

        item_covered = (
            _money(amount * rate) if is_payable and amount is not None else None
        )
        if item_covered is not None:
            covered += item_covered
        assessed.append(
            {
                "name": name,
                "quantity": int(item.get("quantity") or 1),
                "estimated_amount_inr": str(amount) if amount is not None else None,
                "estimated_covered_inr": (
                    str(item_covered) if item_covered is not None else None
                ),
                "payable_under_synthetic_rules": is_payable,
                "amount_known": amount is not None,
                "reason": reason,
            }
        )

    if all_amounts_known:
        total = _money(total)
        covered = min(total, _money(covered))
        out_of_pocket: Decimal | None = _money(total - covered)
    else:
        out_of_pocket = None
    return {
        "items": assessed,
        "estimation_complete": all_amounts_known,
        "estimated_total_inr": str(total) if all_amounts_known else None,
        "covered_amount_inr": str(covered) if all_amounts_known else None,
        "out_of_pocket_inr": str(out_of_pocket) if out_of_pocket is not None else None,
        "currency": "INR",
    }


@router.post("/precheck-claim")
def precheck_claim(
    body: InsurancePrecheckInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("insurance_precheck")
    mode = os.environ.get("INSURANCE_ADAPTER_MODE", "synthetic_policy").strip().casefold()
    if mode != "synthetic_policy":
        raise HTTPException(
            status_code=503,
            detail="No live insurer/TPA adapter is configured for this policy provider.",
        )
    require_synthetic_test_identity(user)

    order: OnlineOrder | None = None
    if body.order_id is not None:
        order = db.scalar(
            select(OnlineOrder).where(
                OnlineOrder.id == body.order_id,
                OnlineOrder.customer_uid == user.uid,
            )
        )
        if order is None:
            raise HTTPException(status_code=404, detail="Order was not found.")
        items = _order_items(order)
    else:
        items = _fixture_items(body.salt_names, body.lab_test_codes)

    estimate = evaluate_synthetic_policy(body.policy_provider, items)
    packet = {
        "packet_type": "synthetic_claim_precheck",
        "policy_provider": body.policy_provider,
        "order_reference": str(order.id) if order else None,
        "gst_invoice_reference": str(order.id) if order and order.bill else None,
        "gst_invoice_available": bool(order and order.bill),
        "electronic_prescription_status": "NOT_GENERATED",
        "missing_documents": [
            "Insurer/TPA eligibility response",
            "Verified GST invoice",
            "Valid prescriber-issued prescription when required",
        ],
        **estimate,
        "final_approval": "TPA_OR_INSURER_DECISION_REQUIRED",
    }
    request_payload = body.model_dump(mode="json")
    request_payload.pop("policy_number", None)
    record_id = uuid.uuid4()
    db.execute(
        text(
            """
            INSERT INTO insurance_precheck_logs (
                id, subject_uid, order_id, policy_provider,
                policy_number_enc, request_enc, response_enc
            )
            VALUES (
                :id, :subject_uid, :order_id, :policy_provider,
                :policy_number_enc, :request_enc, :response_enc
            )
            """
        ),
        {
            "id": record_id,
            "subject_uid": user.uid,
            "order_id": order.id if order else None,
            "policy_provider": body.policy_provider,
            "policy_number_enc": field_encryptor.encrypt_field(body.policy_number.strip()),
            "request_enc": field_encryptor.encrypt_field(
                json.dumps(request_payload, ensure_ascii=False, sort_keys=True)
            ),
            "response_enc": field_encryptor.encrypt_field(
                json.dumps(packet, ensure_ascii=False, sort_keys=True)
            ),
        },
    )
    db.commit()
    return {
        "precheck_id": str(record_id),
        "mode": mode,
        "synthetic": True,
        "packet": packet,
        "disclaimer": (
            "Synthetic estimate only. It is not a benefit guarantee or claim submission; "
            "final approval rests with the TPA/insurer."
        ),
    }
