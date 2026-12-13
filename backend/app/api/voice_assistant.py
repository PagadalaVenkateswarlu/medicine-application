from __future__ import annotations

import hashlib
import logging
import os
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.ai_safety import classify_voice_intent, detect_emergency, normalize_safety_text
from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import require_feature, require_synthetic_test_identity
from app.models import MedicineCabinetItem

router = APIRouter(prefix="/api/ai", tags=["AI safety"])
SupportedLocale = Literal["en", "te", "hi", "ta", "bn", "mr"]

_TTS = {
    "en": {
        "emergency": "Call 112 or 108 now. Go to the nearest emergency department. Do not wait for this app.",
        "refill": "Choose the exact medicine and strength from your cabinet. This only prepares a request; it does not place an order. Confirm with your pharmacist.",
        "dose": "Follow the instructions on your prescription label. I cannot advise dose timing. Contact your pharmacist or prescriber.",
        "handoff": "I cannot prescribe or interpret a medicine request. Please contact your pharmacist or prescriber.",
    },
    "te": {
        "emergency": "ఇప్పుడే 112 లేదా 108 కు కాల్ చేయండి. సమీప అత్యవసర విభాగానికి వెళ్లండి. ఈ యాప్ కోసం వేచి ఉండకండి.",
        "refill": "మీ క్యాబినెట్‌లోని ఖచ్చితమైన మందు మరియు బలాన్ని ఎంచుకోండి. ఇది అభ్యర్థన మాత్రమే; ఆర్డర్ కాదు. మీ ఫార్మసిస్ట్‌తో నిర్ధారించండి.",
        "dose": "మీ ప్రిస్క్రిప్షన్ లేబుల్‌లోని సూచనలను అనుసరించండి. మోతాదు సమయం గురించి నేను సలహా ఇవ్వలేను. ఫార్మసిస్ట్ లేదా వైద్యుడిని సంప్రదించండి.",
        "handoff": "నేను మందును సూచించలేను లేదా ప్రిస్క్రిప్షన్‌ను అర్థం చేసుకోలేను. ఫార్మసిస్ట్ లేదా వైద్యుడిని సంప్రదించండి.",
    },
    "hi": {
        "emergency": "अभी 112 या 108 पर कॉल करें। नजदीकी आपातकालीन विभाग जाएं। इस ऐप का इंतजार न करें।",
        "refill": "अपनी कैबिनेट से सही दवा और उसकी ताकत चुनें। यह केवल अनुरोध तैयार करता है, ऑर्डर नहीं देता। फार्मासिस्ट से पुष्टि करें।",
        "dose": "अपने प्रिस्क्रिप्शन लेबल के निर्देशों का पालन करें। मैं खुराक का समय नहीं बता सकता। फार्मासिस्ट या डॉक्टर से संपर्क करें।",
        "handoff": "मैं दवा लिख या प्रिस्क्रिप्शन की व्याख्या नहीं कर सकता। कृपया फार्मासिस्ट या डॉक्टर से संपर्क करें।",
    },
    "ta": {
        "emergency": "உடனே 112 அல்லது 108-ஐ அழைக்கவும். அருகிலுள்ள அவசர சிகிச்சைப் பிரிவுக்குச் செல்லவும். இந்த செயலிக்காகக் காத்திருக்க வேண்டாம்.",
        "refill": "உங்கள் கேபினெட்டில் உள்ள சரியான மருந்தையும் வலிமையையும் தேர்ந்தெடுக்கவும். இது கோரிக்கையை மட்டும் தயாரிக்கும்; ஆர்டர் செய்யாது. மருந்தாளரிடம் உறுதிப்படுத்தவும்.",
        "dose": "உங்கள் மருந்துச் சீட்டில் உள்ள வழிமுறைகளைப் பின்பற்றவும். மருந்து நேரம் குறித்து நான் ஆலோசனை வழங்க முடியாது. மருந்தாளர் அல்லது மருத்துவரை அணுகவும்.",
        "handoff": "மருந்தை பரிந்துரைக்கவோ மருந்துச் சீட்டை விளக்கவோ என்னால் முடியாது. மருந்தாளர் அல்லது மருத்துவரை அணுகவும்.",
    },
    "bn": {
        "emergency": "এখনই 112 বা 108-এ কল করুন। নিকটতম জরুরি বিভাগে যান। এই অ্যাপের জন্য অপেক্ষা করবেন না।",
        "refill": "আপনার ক্যাবিনেট থেকে সঠিক ওষুধ ও শক্তি বেছে নিন। এটি শুধু অনুরোধ তৈরি করে, অর্ডার দেয় না। ফার্মাসিস্টের সঙ্গে নিশ্চিত করুন।",
        "dose": "আপনার প্রেসক্রিপশন লেবেলের নির্দেশ অনুসরণ করুন। আমি ওষুধের সময় বলতে পারি না। ফার্মাসিস্ট বা চিকিৎসকের সঙ্গে যোগাযোগ করুন।",
        "handoff": "আমি ওষুধ লিখে দিতে বা প্রেসক্রিপশন ব্যাখ্যা করতে পারি না। ফার্মাসিস্ট বা চিকিৎসকের সঙ্গে যোগাযোগ করুন।",
    },
    "mr": {
        "emergency": "आत्ताच 112 किंवा 108 वर कॉल करा. जवळच्या आपत्कालीन विभागात जा. या अॅपची वाट पाहू नका.",
        "refill": "तुमच्या कॅबिनेटमधून अचूक औषध आणि ताकद निवडा. यामुळे फक्त विनंती तयार होते, ऑर्डर नाही. फार्मासिस्टकडून खात्री करा.",
        "dose": "तुमच्या प्रिस्क्रिप्शन लेबलवरील सूचना पाळा. औषधाची वेळ मी सांगू शकत नाही. फार्मासिस्ट किंवा डॉक्टरांशी संपर्क साधा.",
        "handoff": "मी औषध लिहून देऊ किंवा प्रिस्क्रिप्शनचा अर्थ सांगू शकत नाही. फार्मासिस्ट किंवा डॉक्टरांशी संपर्क साधा.",
    },
}
logger = logging.getLogger(__name__)


class AudioMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    duration_ms: int | None = Field(default=None, ge=0, le=300_000)
    content_type: str | None = Field(default=None, max_length=80)


class VoiceAssistantInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transcript_text: str = Field(min_length=1, max_length=500)
    locale: SupportedLocale = "en"
    audio_metadata: AudioMetadata | None = None


class PrevisitBriefInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    voice_note_text: str = Field(min_length=1, max_length=1000)
    locale: SupportedLocale = "en"
    duration_ms: int = Field(default=30_000, ge=1, le=30_000)


def _voice_mode() -> str:
    mode = os.environ.get(
        "VOICE_AGENT_MODE",
        "synthetic_voice"
        if os.environ.get("APP_ENV", "production").strip().casefold() == "development"
        else "disabled",
    ).strip().casefold()
    if mode not in {"synthetic_voice", "vertex_live", "disabled"}:
        raise HTTPException(
            status_code=503,
            detail="VOICE_AGENT_MODE must be synthetic_voice, vertex_live, or disabled.",
        )
    if mode == "vertex_live":
        raise HTTPException(status_code=503, detail="The Vertex voice adapter is not configured.")
    if mode == "disabled":
        raise HTTPException(status_code=404, detail="The voice assistant is not configured.")
    return mode


@router.post("/voice-assistant")
def voice_assistant(
    payload: VoiceAssistantInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    locale = payload.locale
    transcript = payload.transcript_text.strip()
    if detect_emergency(transcript, locale):
        phone_hash = hashlib.sha256(
            (user.phone_number or user.uid).encode("utf-8")
        ).hexdigest()
        alert_logged = True
        try:
            db.execute(
                text(
                    "SELECT set_config('app.escalation_phone_hash', :phone_hash, true)"
                ),
                {"phone_hash": phone_hash},
            )
            db.execute(
                text(
                    """
                    INSERT INTO clinical_escalation_queue (
                        phone_hash, trigger_source, priority, signal_kind, created_at
                    )
                    VALUES (:phone_hash, 'VOICE_EMERGENCY_KEYWORD', 'CRITICAL', 'EMERGENCY', NOW())
                    """
                ),
                {"phone_hash": phone_hash},
            )
            db.commit()
        except SQLAlchemyError:
            db.rollback()
            logger.exception("Could not persist a voice emergency escalation event.")
            alert_logged = False
        return {
            "mode": "deterministic_emergency_guard",
            "synthetic": False,
            "emergency": True,
            "intent": "EMERGENCY_ESCALATION",
            "matched_cabinet_items": [],
            "tts_response_text": _TTS[locale]["emergency"],
            "emergency_numbers": ["112", "108"],
            "alert_logged": alert_logged,
            "raw_audio_stored": False,
        }

    require_feature("ai_expansion")
    mode = _voice_mode()
    require_synthetic_test_identity(user)
    intent = classify_voice_intent(transcript)
    cabinet_items: list[dict[str, object]] = []
    if intent == "REFILL_REQUEST":
        normalized_transcript = normalize_safety_text(transcript)
        items = db.scalars(
            select(MedicineCabinetItem)
            .where(
                MedicineCabinetItem.subject_uid == user.uid,
                MedicineCabinetItem.expiry_date >= text("to_char(CURRENT_DATE, 'YYYY-MM-DD')"),
                MedicineCabinetItem.safety_status.not_in(
                    ("RECALLED_BATCH", "EXPIRED", "QUARANTINED")
                ),
            )
            .order_by(MedicineCabinetItem.medicine_name)
            .limit(100)
        ).all()
        for item in items:
            name = normalize_safety_text(item.medicine_name)
            if name and name in normalized_transcript:
                cabinet_items.append(
                    {
                        "id": item.id,
                        "medicine_name": item.medicine_name,
                        "strength": item.strength,
                    }
                )

    tts_key = {
        "REFILL_REQUEST": "refill",
        "DOSE_TIMING_INFO": "dose",
        "PHARMACIST_HANDOFF": "handoff",
    }[intent]
    return {
        "mode": mode,
        "synthetic": True,
        "emergency": False,
        "intent": intent,
        "matched_cabinet_items": cabinet_items,
        "tts_response_text": _TTS[locale][tts_key],
        "raw_audio_stored": False,
    }


@router.post("/previsit-doctor-brief")
def previsit_doctor_brief(
    payload: PrevisitBriefInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("ai_expansion")
    require_feature("care_coordination")
    cabinet = db.execute(
        text(
            """
            SELECT medicine_name, strength, normalized_salts
            FROM medicine_cabinet_items
            WHERE subject_uid = current_setting('app.user_id', true)
            ORDER BY medicine_name
            LIMIT 100
            """
        )
    ).mappings().all()
    vitals = db.execute(
        text(
            """
            SELECT device_type, readings_enc, source, recorded_at
            FROM patient_vitals_logs
            WHERE subject_uid = current_setting('app.user_id', true)
            ORDER BY recorded_at DESC
            LIMIT 20
            """
        )
    ).mappings().all()
    missed = db.execute(
        text(
            """
            SELECT scheduled_at, status, skip_reason
            FROM adherence_checkin_events
            WHERE user_id = current_setting('app.user_id', true)
              AND status = 'skipped'
            ORDER BY scheduled_at DESC
            LIMIT 20
            """
        )
    ).mappings().all()
    active_salts = []
    for item in cabinet:
        normalized = item["normalized_salts"]
        if isinstance(normalized, list):
            active_salts.extend(
                str(salt.get("salt_name"))
                for salt in normalized
                if isinstance(salt, dict) and salt.get("salt_name")
            )
    active_salts = list(dict.fromkeys(active_salts))
    return {
        "title": "Doctor Pre-Visit Summary",
        "language": payload.locale,
        "voice_note_duration_ms": payload.duration_ms,
        "voice_note_summary": normalize_safety_text(payload.voice_note_text),
        "recent_vitals": [
            {
                "device_type": row["device_type"],
                "source": row["source"],
                "recorded_at": row["recorded_at"].isoformat(),
            }
            for row in vitals
        ],
        "missed_dose_reasons": [
            {
                "scheduled_at": row["scheduled_at"].isoformat(),
                "skip_reason": row["skip_reason"],
            }
            for row in missed
        ],
        "active_medicines": [
            {
                "medicine_name": row["medicine_name"],
                "strength": row["strength"],
            }
            for row in cabinet
        ],
        "active_salts": active_salts,
        "raw_audio_stored": False,
        "requires_human_verification": True,
        "confidence_score": 0.75,
        "disclaimer": "This summary organizes patient-entered information only. It is not a diagnosis or prescription.",
    }
