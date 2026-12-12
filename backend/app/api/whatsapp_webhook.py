from __future__ import annotations

import hashlib
import hmac
import os
import re

import httpx
from fastapi import APIRouter, HTTPException, Query, Request, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

router = APIRouter(prefix="/api/webhooks/whatsapp", tags=["whatsapp"])

EMERGENCY_KEYWORDS = {
    "chest pain", "breathing difficulty", "cant breathe", "fainting",
    "swelling", "bleeding", "seizure", "unconscious", "chati mein dard",
    "sans lene mein dikkat", "gunde noppi", "oopiri adatledu",
}

VERNACULAR_TEMPLATES = {
    "en": "Reminder: Please take your {drug_name} ({dosage}) {food_timing}. Tap below to confirm.",
    "te": "గుర్తుచేస్తున్నాము: దయచేసి మీ {drug_name} ({dosage}) {food_timing} వేసుకోండి. నిర్ధారించడానికి క్రింద నొక్కండి.",
    "hi": "अनुस्मरण: कृपया अपनी {drug_name} ({dosage}) {food_timing} लें। पुष्टि करने के लिए नीचे टैप करें।",
    "ta": "நினைவூட்டல்: தயவுசெய்து உங்கள் {drug_name} ({dosage}) {food_timing} எடுத்துக்கொள்ளவும்.",
}


def verify_meta_signature(raw_body: bytes, signature_header: str | None) -> bool:
    secret = os.getenv("WHATSAPP_APP_SECRET")
    if not secret or not signature_header or not signature_header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(f"sha256={expected}", signature_header)


@router.get("")
async def verify_whatsapp_webhook(
    hub_mode: str = Query(None, alias="hub.mode"),
    hub_verify_token: str = Query(None, alias="hub.verify_token"),
    hub_challenge: str = Query(None, alias="hub.challenge"),
):
    verify_token = os.getenv("WHATSAPP_VERIFY_TOKEN")
    if (
        verify_token
        and hub_mode == "subscribe"
        and hmac.compare_digest(hub_verify_token or "", verify_token)
    ):
        return Response(content=hub_challenge or "", media_type="text/plain")
    raise HTTPException(status_code=403, detail="Webhook verification failed")


@router.post("")
async def receive_whatsapp_event(request: Request):
    raw_body = await request.body()
    if not verify_meta_signature(raw_body, request.headers.get("X-Hub-Signature-256")):
        raise HTTPException(status_code=401, detail="Invalid X-Hub-Signature-256")

    payload = await request.json()
    db_generator = get_db()
    db = next(db_generator)
    try:
        for entry in payload.get("entry", []):
            for change in entry.get("changes", []):
                value = change.get("value", {})
                for message in value.get("messages", []):
                    phone = message.get("from")
                    if not phone:
                        continue
                    if message.get("type") == "interactive":
                        button_id = message.get("interactive", {}).get("button_reply", {}).get("id", "")
                        await handle_interactive_reply(db, phone, button_id)
                    elif message.get("type") == "text":
                        await handle_text_reply(db, phone, message.get("text", {}).get("body", "").strip())
    finally:
        db.close()
    return {"status": "received"}


async def handle_interactive_reply(db: Session, phone_e164: str, button_id: str) -> None:
    if button_id.startswith("DOSE_TAKEN:"):
        schedule_id = button_id.split(":", 1)[1]
        phone_hash = _set_phone_hash_context(db, phone_e164, "adherence_phone_hash")
        db.execute(
            text(
                "INSERT INTO adherence_logs (schedule_id, phone_hash, status, logged_at) "
                "VALUES (:sid, :phone_hash, 'TAKEN', NOW())"
            ),
            {"sid": schedule_id, "phone_hash": phone_hash},
        )
        db.commit()
        await send_whatsapp_text(phone_e164, "Dose logged as taken. Your caregiver dashboard has been updated.")
    elif button_id.startswith("NEED_REFILL:"):
        drug_id = button_id.split(":", 1)[1]
        db.execute(
            text(
                "INSERT INTO caregiver_alerts (phone_hash, alert_type, reference_id, created_at) "
                "VALUES (encode(sha256(:phone::bytea), 'hex'), 'REFILL_REQUESTED', :did, NOW())"
            ),
            {"phone": phone_e164, "did": drug_id},
        )
        db.commit()
        await send_whatsapp_text(phone_e164, "Refill request notified to your caregiver and linked pharmacy.")
    elif button_id.startswith("SIDE_EFFECT:"):
        phone_hash = _set_phone_hash_context(db, phone_e164, "escalation_phone_hash")
        db.execute(
            text(
                "INSERT INTO clinical_escalation_queue (phone_hash, trigger_source, priority, signal_kind, created_at) "
                "VALUES (:phone_hash, 'WHATSAPP_SIDE_EFFECT_BTN', 'HIGH', 'ADVERSE_REACTION', NOW())"
            ),
            {"phone_hash": phone_hash},
        )
        db.commit()
        await send_whatsapp_text(
            phone_e164,
            "A licensed pharmacist/tele-doctor has been alerted. If you have chest pain or breathing trouble, call 112 or 108 immediately.",
        )


async def handle_text_reply(db: Session, phone_e164: str, text_body: str) -> None:
    normalized = text_body.lower()
    if any(keyword in normalized for keyword in EMERGENCY_KEYWORDS):
        phone_hash = _set_phone_hash_context(db, phone_e164, "escalation_phone_hash")
        db.execute(
            text(
                "INSERT INTO clinical_escalation_queue (phone_hash, trigger_source, priority, created_at) "
                "VALUES (:phone_hash, 'EMERGENCY_KEYWORD', 'CRITICAL', NOW())"
            ),
            {"phone_hash": phone_hash},
        )
        db.commit()
        await send_whatsapp_text(
            phone_e164,
            "URGENT SAFETY ALERT: Call 112 or 108 or visit the nearest hospital emergency room immediately.",
        )
        return
    await send_whatsapp_text(
        phone_e164,
        "Thank you. Your note has been shared with your assigned pharmacy team.",
    )


def _set_phone_hash_context(db: Session, phone_e164: str, setting: str) -> str:
    if setting not in {"adherence_phone_hash", "escalation_phone_hash"}:
        raise ValueError("Unsupported phone-hash RLS context.")
    digits = re.sub(r"\D", "", phone_e164)
    if not digits:
        raise ValueError("A valid sender phone number is required.")
    phone_hash = hashlib.sha256(f"+{digits}".encode("utf-8")).hexdigest()
    db.execute(
        text(f"SELECT set_config('app.{setting}', :phone_hash, true)"),
        {"phone_hash": phone_hash},
    )
    return phone_hash


async def send_adherence_checkin_buttons(
    phone_e164: str,
    schedule_id: str,
    drug_id: str,
    drug_name: str,
    dosage: str,
    food_timing: str,
    locale: str = "en",
) -> None:
    template = VERNACULAR_TEMPLATES.get(locale, VERNACULAR_TEMPLATES["en"])
    message_text = template.format(drug_name=drug_name, dosage=dosage, food_timing=food_timing)
    await _send_graph(
        {
            "messaging_product": "whatsapp",
            "to": phone_e164,
            "type": "interactive",
            "interactive": {
                "type": "button",
                "body": {"text": message_text},
                "action": {"buttons": [
                    {"type": "reply", "reply": {"id": f"DOSE_TAKEN:{schedule_id}", "title": "Taken"}},
                    {"type": "reply", "reply": {"id": f"NEED_REFILL:{drug_id}", "title": "Need Refill"}},
                    {"type": "reply", "reply": {"id": f"SIDE_EFFECT:{schedule_id}", "title": "Feeling Unwell"}},
                ]},
            },
        }
    )


async def send_whatsapp_text(phone_e164: str, text_body: str) -> None:
    await _send_graph(
        {
            "messaging_product": "whatsapp",
            "to": phone_e164,
            "type": "text",
            "text": {"body": text_body},
        }
    )


async def _send_graph(body: dict) -> None:
    token = os.getenv("WHATSAPP_ACCESS_TOKEN")
    phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
    if not token or not phone_number_id:
        raise RuntimeError("WhatsApp Cloud API is not configured.")
    url = f"https://graph.facebook.com/v21.0/{phone_number_id}/messages"
    async with httpx.AsyncClient(timeout=10.0) as client:
        response = await client.post(
            url,
            json=body,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        )
        response.raise_for_status()
