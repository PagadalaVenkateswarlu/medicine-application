from __future__ import annotations

import re
import unicodedata
from typing import Any

from app.ai_safety import detect_emergency

EMAIL_PATTERN = re.compile(r"(?<![\w.+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
INDIAN_MOBILE_PATTERN = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}")


def redact_pii(text: str) -> str:
    scrubbed = EMAIL_PATTERN.sub("[REDACTED_EMAIL]", text)
    return INDIAN_MOBILE_PATTERN.sub("[REDACTED_MOBILE]", scrubbed)


def apply_pre_llm_guard(message: str, locale: str = "en") -> dict[str, Any] | None:
    normalized = unicodedata.normalize("NFKC", message).casefold()
    if re.search(r"(?<!\d)(112|108)(?!\d)", normalized) or any(
        detect_emergency(message, candidate)
        for candidate in ("en", "te", "hi", "ta", "bn", "mr")
    ):
        return {
            "status": "emergency_escalation",
            "emergency_numbers": ["112", "108"],
            "message": "Call 112 or 108 now. Do not wait for this app.",
            "pipeline_stopped": True,
        }
    return None
