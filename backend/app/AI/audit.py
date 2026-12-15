from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any


def minimized_audit_event(
    *,
    tenant_id: str,
    subject_id: str,
    action: str,
    result: str,
) -> dict[str, Any]:
    minimized = {
        "tenant_hash": hashlib.sha256(tenant_id.encode("utf-8")).hexdigest(),
        "subject_hash": hashlib.sha256(subject_id.encode("utf-8")).hexdigest(),
        "action": action,
        "result": result,
    }
    canonical = json.dumps(minimized, sort_keys=True, separators=(",", ":"))
    return {
        **minimized,
        "payload_sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
