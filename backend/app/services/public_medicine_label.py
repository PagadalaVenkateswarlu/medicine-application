from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit


def public_label_information(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, dict) or not value.get("reviewed_at"):
        return None
    fields = (
        "uses",
        "precautions",
        "side_effects",
        "source_title",
        "source_url",
        "reviewed_at",
    )
    if any(not isinstance(value.get(field), str) or not value[field].strip() for field in fields):
        return None
    try:
        source = urlsplit(value["source_url"])
    except ValueError:
        return None
    if source.scheme != "https" or not source.hostname or source.username or source.password:
        return None
    return {field: value[field] for field in fields}
