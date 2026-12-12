from __future__ import annotations

import hashlib
import hmac
import os

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_tenant_db

router = APIRouter(prefix="/api/payments", tags=["payments"])


def _client():
    try:
        import razorpay
    except Exception as error:
        raise RuntimeError("Razorpay SDK is not installed.") from error
    key_id = os.getenv("RAZORPAY_KEY_ID")
    key_secret = os.getenv("RAZORPAY_KEY_SECRET")
    if not key_id or not key_secret:
        raise RuntimeError("Razorpay credentials are not configured.")
    return razorpay.Client(auth=(key_id, key_secret))


@router.post("/create-split-order")
async def create_split_order(
    order_id: str,
    amount_paise: int,
    pharmacy_linked_account_id: str,
    commission_bps: int = 1200,
):
    if amount_paise < 100 or commission_bps < 0 or commission_bps >= 10000:
        raise HTTPException(status_code=400, detail="Invalid split-payment parameters.")
    platform_fee = int(amount_paise * commission_bps / 10000)
    pharmacy_payout = amount_paise - platform_fee
    rzp_order = _client().order.create(
        {
            "amount": amount_paise,
            "currency": "INR",
            "receipt": order_id,
            "transfers": [
                {
                    "account": pharmacy_linked_account_id,
                    "amount": pharmacy_payout,
                    "currency": "INR",
                    "notes": {"order_id": order_id, "settlement": "T+1"},
                    "on_hold": 0,
                }
            ],
        }
    )
    return {"razorpay_order_id": rzp_order["id"], "amount": amount_paise}


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    db: Session = Depends(get_tenant_db),
):
    raw_body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")
    secret = os.getenv("RAZORPAY_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(status_code=503, detail="Razorpay webhook is not configured.")
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    payload = await request.json()
    if payload.get("event") == "payment.captured":
        try:
            entity = payload["payload"]["payment"]["entity"]
            receipt_order_id = entity["notes"]["order_id"]
        except (KeyError, TypeError):
            raise HTTPException(status_code=400, detail="Invalid payment payload.")
        db.execute(
            text(
                "UPDATE online_orders SET payment_status = 'PAID', "
                "razorpay_payment_id = :payment_id, razorpay_order_id = :rzp_order_id "
                "WHERE id = :oid"
            ),
            {
                "oid": receipt_order_id,
                "payment_id": entity.get("id"),
                "rzp_order_id": entity.get("order_id"),
            },
        )
        db.commit()
    return {"status": "ok"}
