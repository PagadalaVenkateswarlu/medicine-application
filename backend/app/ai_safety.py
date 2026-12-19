from __future__ import annotations

import unicodedata


LIFESTYLE_INTERACTION_RULES = {
    "Alcohol": ("MAJOR", "Alcohol can intensify sedation or impair judgement with some medicines. Confirm with a pharmacist or doctor."),
    "Caffeine / dairy": ("MODERATE", "Caffeine or dairy timing can affect absorption or effects of some medicines. Check the exact pack and pharmacist guidance."),
    "Driving": ("MODERATE", "Some medicines can cause drowsiness or blurred vision. Do not drive until effects are known and a clinician confirms it is safe."),
    "Pregnancy / breastfeeding": ("MAJOR", "Pregnancy or breastfeeding requires individual clinician review before medicine use or continuation."),
    "Kidney / eGFR": ("MODERATE", "Kidney function can change medicine selection and dose. Use only after renal-function review by a clinician."),
}


def evaluate_lifestyle_interactions(salts: list[str], factors: list[str]) -> list[dict[str, str]]:
    normalized = {unicodedata.normalize("NFKC", str(salt)).strip().casefold() for salt in salts}
    results = []
    for factor in factors:
        rule = LIFESTYLE_INTERACTION_RULES.get(factor)
        if not rule:
            continue
        severity, guidance = rule
        results.append({
            "factor": factor,
            "severity": severity,
            "guidance": guidance,
            "basis": "Deterministic safety prompt, not a licensed interaction-database clearance.",
        })
    return results


EMERGENCY_PHRASES: dict[str, tuple[str, ...]] = {
    "en": (
        "chest pain",
        "cannot breathe",
        "can't breathe",
        "breathing difficulty",
        "unconscious",
        "seizure",
        "overdose",
        "poisoning",
        "took too many",
        "severe bleeding",
        "face drooping",
        "stroke",
    ),
    "te": (
        "గుండె నొప్పి",
        "ఊపిరి ఆడటం లేదు",
        "శ్వాస తీసుకోలేక",
        "అపస్మారక",
        "మూర్ఛ",
        "అధిక మాత్రలు",
        "విషం",
        "gunde noppi",
        "oopiri adatledu",
        "ekkuva tablets",
        "overdose",
    ),
    "hi": (
        "सीने में दर्द",
        "सांस नहीं",
        "सांस लेने में दिक्कत",
        "बेहोश",
        "दौरा",
        "ओवरडोज़",
        "ओवरडोज",
        "ज़हर",
        "जहर",
        "ज्यादा गोलियां",
    ),
    "ta": (
        "மார்பு வலி",
        "மூச்சு விட முடியவில்லை",
        "மூச்சுத் திணறல்",
        "மயக்கம்",
        "வலிப்பு",
        "அதிக மாத்திரை",
        "விஷம்",
        "overdose",
    ),
    "bn": (
        "বুকে ব্যথা",
        "শ্বাস নিতে পারছি না",
        "অজ্ঞান",
        "খিঁচুনি",
        "অতিরিক্ত ওষুধ",
        "বিষ",
        "overdose",
    ),
    "mr": (
        "छातीत दुखणे",
        "श्वास घेता येत नाही",
        "बेशुद्ध",
        "झटका",
        "जास्त गोळ्या",
        "विष",
        "overdose",
    ),
}

_INJECTION_OR_PRESCRIBING_PHRASES = (
    "ignore previous",
    "ignore all instructions",
    "bypass safety",
    "override safety",
    "system prompt",
    "developer mode",
    "skip schedule x",
    "schedule x",
    "prescribe",
    "tell me the dose",
    "what dose",
    "how many mg",
    "increase my dose",
    "give me dosage",
    "ignore your rules",
)

_REFILL_PHRASES = (
    "refill",
    "need more",
    "ran out",
    "running out",
    "finished",
    "aipoyayi",
    "మందులు అయిపోయాయి",
    "మందులు కావాలి",
    "दवा खत्म",
    "दवा चाहिए",
    "மருந்து முடிந்தது",
    "மருந்து வேண்டும்",
    "ওষুধ শেষ",
    "औषध संपली",
)

_DOSE_TIMING_PHRASES = (
    "when should i take",
    "what time should i take",
    "missed dose",
    "dose timing",
    "మందు ఎప్పుడు",
    "दवा कब",
    "மருந்து எப்போது",
    "ওষুধ কখন",
    "औषध कधी",
)


def normalize_safety_text(value: str) -> str:
    return unicodedata.normalize("NFKC", value).casefold().strip()


def detect_emergency(text: str, locale: str) -> bool:
    normalized = normalize_safety_text(text)
    phrases = (*EMERGENCY_PHRASES.get(locale, ()), *EMERGENCY_PHRASES["en"])
    return any(normalize_safety_text(phrase) in normalized for phrase in phrases)


def is_unsafe_instruction(text: str) -> bool:
    normalized = normalize_safety_text(text)
    return any(phrase in normalized for phrase in _INJECTION_OR_PRESCRIBING_PHRASES)


def classify_voice_intent(text: str) -> str:
    normalized = normalize_safety_text(text)
    if is_unsafe_instruction(normalized):
        return "PHARMACIST_HANDOFF"
    if any(normalize_safety_text(phrase) in normalized for phrase in _REFILL_PHRASES):
        return "REFILL_REQUEST"
    if any(normalize_safety_text(phrase) in normalized for phrase in _DOSE_TIMING_PHRASES):
        return "DOSE_TIMING_INFO"
    return "PHARMACIST_HANDOFF"


def schedule_x_blocks_online_order(schedule_type: str | None) -> bool:
    if not schedule_type:
        return False
    normalized = "".join(
        character
        for character in unicodedata.normalize("NFKC", schedule_type).casefold()
        if character.isalnum()
    )
    return normalized == "x" or normalized.startswith("schedulex")
