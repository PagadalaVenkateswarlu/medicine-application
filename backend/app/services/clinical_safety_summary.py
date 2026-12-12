from __future__ import annotations

from typing import Any


_ALLOWED_ALERT_TYPES = frozenset({"INTERACTION", "RENAL_DOSE_FLAG"})
_ALLOWED_SEVERITIES = frozenset({"MAJOR", "CONTRAINDICATED"})
_REVIEW_MESSAGE = (
    "A stored clinical safety rule requires review by a registered pharmacist or clinician."
)


def summarize_checkout_safety(result: dict[str, Any]) -> dict[str, object]:
    alerts = result.get("alerts", [])
    safe_alerts = []
    if isinstance(alerts, list):
        for alert in alerts:
            if not isinstance(alert, dict):
                continue
            alert_type = alert.get("type")
            severity = alert.get("severity")
            safe_alerts.append(
                {
                    "type": (
                        alert_type
                        if isinstance(alert_type, str) and alert_type in _ALLOWED_ALERT_TYPES
                        else "REVIEW"
                    ),
                    "severity": (
                        severity
                        if isinstance(severity, str) and severity in _ALLOWED_SEVERITIES
                        else "REVIEW"
                    ),
                    "message": _REVIEW_MESSAGE,
                }
            )
    return {
        "requires_pharmacist_review": bool(result.get("requires_pharmacist_review")),
        "alerts": safe_alerts,
    }
