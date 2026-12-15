from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from app.middleware.rate_limiter import redis_client

_memory_calls: dict[str, int] = {}
_memory_tokens: dict[str, int] = {}


def _positive_int(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
        return value if value > 0 else default
    except (TypeError, ValueError):
        return default


async def consume_tenant_ai_quota(*, tenant_id: str, estimated_tokens: int) -> None:
    day = datetime.now(timezone.utc).strftime("%Y%m%d")
    call_limit = _positive_int("TENANT_AI_DAILY_CALL_QUOTA", 100)
    token_limit = _positive_int("TENANT_AI_DAILY_TOKEN_QUOTA", 100000)
    call_key = f"tenant-ai:{tenant_id}:{day}:calls"
    token_key = f"tenant-ai:{tenant_id}:{day}:tokens"

    if redis_client is not None:
        script = """
local calls = redis.call('INCR', KEYS[1])
local tokens = redis.call('INCRBY', KEYS[2], tonumber(ARGV[1]))
redis.call('EXPIRE', KEYS[1], ARGV[2])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return {calls, tokens}
"""
        midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
        ttl = int((midnight - datetime.now(timezone.utc)).total_seconds()) + 300
        quota = await redis_client.eval(
            script,
            2,
            call_key,
            token_key,
            max(1, estimated_tokens),
            ttl,
        )
        call_count, token_count = int(quota[0]), int(quota[1])
        if call_count > call_limit or token_count > token_limit:
            raise HTTPException(status_code=429, detail="Tenant daily AI call or token quota exceeded.")
        return

    call_count = _memory_calls.get(call_key, 0) + 1
    token_count = _memory_tokens.get(token_key, 0) + max(1, estimated_tokens)
    _memory_calls[call_key] = call_count
    _memory_tokens[token_key] = token_count
    if call_count > call_limit or token_count > token_limit:
        raise HTTPException(status_code=429, detail="Tenant daily AI call or token quota exceeded.")
