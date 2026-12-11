"""Minimal Meta WhatsApp Cloud API sender for consented generic order updates."""

from __future__ import annotations

import json
import logging
import os
import re
import urllib.error
import urllib.request
from pathlib import Path

logger = logging.getLogger(__name__)


def send_order_update(phone_number: str | None) -> str:
    if os.environ.get("WHATSAPP_NOTIFICATION_MODE", "local").strip().lower() != "api":
        return "local_only"
    if os.environ.get("APP_ENV", "development").strip().lower() not in {
        "staging",
        "production",
    }:
        return "local_only"
    if not phone_number or not re.fullmatch(r"\+[1-9]\d{7,14}", phone_number):
        return "invalid_phone"

    access_token = os.environ.get("WHATSAPP_ACCESS_TOKEN", "").strip()
    token_file = os.environ.get("WHATSAPP_ACCESS_TOKEN_FILE")
    if not access_token and token_file:
        try:
            access_token = Path(token_file).read_text(encoding="utf-8").strip()
        except OSError:
            logger.error("WhatsApp access token file could not be read.")
            return "failed"

    phone_number_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    api_version = os.environ.get("WHATSAPP_GRAPH_API_VERSION", "").strip()
    template_name = os.environ.get("WHATSAPP_ORDER_UPDATE_TEMPLATE", "").strip()
    template_language = os.environ.get("WHATSAPP_TEMPLATE_LANGUAGE", "en").strip()
    if (
        not access_token
        or not re.fullmatch(r"\d{5,32}", phone_number_id)
        or not re.fullmatch(r"v\d+\.\d+", api_version)
        or not re.fullmatch(r"[a-z0-9_]{1,128}", template_name)
        or not re.fullmatch(r"[a-z]{2}(?:_[A-Z]{2})?", template_language)
    ):
        return "not_configured"

    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": phone_number,
        "type": "template",
        "template": {
            "name": template_name,
            "language": {"code": template_language},
        },
    }
    request = urllib.request.Request(
        f"https://graph.facebook.com/{api_version}/{phone_number_id}/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return "accepted" if response.status == 200 else "failed"
    except urllib.error.HTTPError as error:
        logger.error("WhatsApp Cloud API returned HTTP %s.", error.code)
        return "failed"
    except (urllib.error.URLError, TimeoutError) as error:
        logger.error("WhatsApp Cloud API request failed: %s.", type(error).__name__)
        return "failed"
