from __future__ import annotations

import os
import time
import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from collections import OrderedDict, deque
from threading import Lock

from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

try:
    import redis.asyncio as redis
except Exception:
    redis = None


class _MemorySlidingWindow:
    def __init__(self) -> None:
        self.windows: OrderedDict[str, deque[float]] = OrderedDict()
        self.lock = Lock()

    def consume(self, key: str, limit: int, window_seconds: int) -> int:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self.lock:
            window = self.windows.setdefault(key, deque())
            while window and window[0] <= cutoff:
                window.popleft()
            window.append(now)
            return len(window)


_memory_limiter = _MemorySlidingWindow()


class _MemoryDailyQuota:
    def __init__(self) -> None:
        self.values: dict[str, int] = {}
        self.lock = Lock()

    def increment(self, key: str, amount: int) -> int:
        with self.lock:
            self.values[key] = int(self.values.get(key, 0)) + amount
            return int(self.values[key])


_memory_ai_quota = _MemoryDailyQuota()

redis_client = (
    redis.from_url(
        os.getenv("REDIS_URL"),
        decode_responses=True,
    )
    if redis is not None and os.getenv("REDIS_URL")
    else None
)


def _subject_id(request: Request) -> str:
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer ") and len(authorization) > 7:
        return "user:" + hashlib.sha256(
            authorization[7:].strip().encode("utf-8")
        ).hexdigest()[:32]
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return "ip:" + forwarded.split(",", 1)[0].strip()
    client = request.client.host if request.client else "unknown"
    return "ip:" + client


def _positive_int(name: str, default: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
        return value if value > 0 else default
    except (TypeError, ValueError):
        return default


def _retry_after_seconds(window_seconds: int, oldest_timestamp: float | None) -> int:
    if oldest_timestamp is None:
        return window_seconds
    now = time.time()
    return max(1, int(oldest_timestamp + window_seconds - now + 0.999))


async def _consume_redis_sliding(
    key: str,
    limit: int,
    window_seconds: int,
) -> tuple[int, int]:
    now = time.time()
    member = f"{uuid.uuid4().hex}:{now}"
    script = """
local removed = redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1])
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[4])
local count = redis.call('ZCARD', KEYS[1])
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
if #oldest > 0 then
  return {count, oldest[2]}
end
return {count, 0}
"""
    result = await redis_client.eval(
        script,
        1,
        key,
        now - window_seconds,
        now,
        member,
        window_seconds + 60,
    )
    request_count = int(result[0])
    oldest_timestamp = float(result[1]) if float(result[1]) > 0 else None
    return int(request_count), _retry_after_seconds(window_seconds, oldest_timestamp)


def _seconds_until_utc_midnight() -> int:
    now = datetime.now(timezone.utc)
    midnight = datetime.combine(
        now.date() + timedelta(days=1),
        datetime.min.time(),
        tzinfo=timezone.utc,
    )
    return max(1, int((midnight - now).total_seconds()))


async def consume_ai_daily_quota(
    request: Request,
    *,
    estimated_tokens: int,
) -> None:
    path = request.url.path
    if not (
        path.startswith("/api/ai/")
        or path.startswith("/api/vision/")
        or path.startswith("/api/voice/")
    ):
        return
    subject = _subject_id(request)
    day = datetime.now(timezone.utc).strftime("%Y%m%d")
    call_limit = _positive_int("AI_DAILY_CALL_QUOTA", 100)
    token_limit = _positive_int("AI_DAILY_TOKEN_QUOTA", 100000)
    voice_call_limit = _positive_int("VOICE_DAILY_CALL_QUOTA", call_limit)
    voice_token_limit = _positive_int("VOICE_DAILY_TOKEN_QUOTA", token_limit)
    is_voice = path.startswith("/api/voice/") or path.startswith("/api/ai/voice")
    call_limit = voice_call_limit if is_voice else call_limit
    token_limit = voice_token_limit if is_voice else token_limit
    retry_after = _seconds_until_utc_midnight()

    if redis_client is not None:
        try:
            call_key = f"ai-quota:{day}:calls:{subject}"
            token_key = f"ai-quota:{day}:tokens:{subject}"
            quota_script = """
local calls = redis.call('INCR', KEYS[1])
local tokens = redis.call('INCRBY', KEYS[2], tonumber(ARGV[1]))
redis.call('EXPIRE', KEYS[1], ARGV[2])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return {calls, tokens}
"""
            quota = await redis_client.eval(
                quota_script,
                2,
                call_key,
                token_key,
                max(1, estimated_tokens),
                retry_after + 300,
            )
            call_count, token_count = int(quota[0]), int(quota[1])
            if int(call_count) > call_limit or int(token_count) > token_limit:
                raise HTTPException(
                    status_code=429,
                    detail="Daily AI call or token quota exceeded.",
                    headers={"Retry-After": str(retry_after)},
                )
            return
        except HTTPException:
            raise
        except Exception:
            pass

    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    if environment in {"staging", "production"}:
        raise HTTPException(
            status_code=503,
            detail="Distributed AI quota service is unavailable.",
            headers={"Retry-After": "30"},
        )
    call_count = _memory_ai_quota.increment(
        f"ai-quota:{day}:calls:{subject}",
        1,
    )
    token_count = _memory_ai_quota.increment(
        f"ai-quota:{day}:tokens:{subject}",
        max(1, estimated_tokens),
    )
    if call_count > call_limit or token_count > token_limit:
        raise HTTPException(
            status_code=429,
            detail="Daily AI call or token quota exceeded.",
            headers={"Retry-After": str(retry_after)},
        )


async def distributed_rate_limit(
    request: Request, limit: int = 30, window_seconds: int = 60
) -> None:
    user_id = getattr(request.state, "user_id", None) or _subject_id(request)
    route_key = f"rl:{request.url.path}:{user_id}"

    if redis_client is not None:
        try:
            request_count, retry_after = await _consume_redis_sliding(
                route_key,
                limit,
                window_seconds,
            )
        except HTTPException:
            raise
        except Exception:
            environment = os.environ.get("APP_ENV", "production").strip().casefold()
            if environment in {"staging", "production"}:
                raise HTTPException(
                    status_code=503,
                    detail="Distributed rate limiting is unavailable.",
                    headers={"Retry-After": "30"},
                )
            request_count = _memory_limiter.consume(route_key, limit, window_seconds)
            retry_after = _retry_after_seconds(
                window_seconds,
                None,
            )
    else:
        request_count = _memory_limiter.consume(route_key, limit, window_seconds)
        retry_after = _retry_after_seconds(window_seconds, None)
        environment = os.environ.get("APP_ENV", "production").strip().casefold()
        if environment in {"staging", "production"}:
            raise HTTPException(
                status_code=503,
                detail="Distributed rate limiting is unavailable.",
                headers={"Retry-After": str(retry_after)},
            )

    if request_count > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait before retrying.",
            headers={"Retry-After": str(retry_after)},
        )
