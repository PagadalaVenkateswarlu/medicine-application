from __future__ import annotations

import os
import time
from collections import OrderedDict, deque
from threading import Lock

from fastapi import HTTPException, Request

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

redis_client = (
    redis.from_url(
        os.getenv("REDIS_URL", "redis://10.0.0.5:6379/0"),
        decode_responses=True,
    )
    if redis is not None
    else None
)


async def distributed_rate_limit(
    request: Request, limit: int = 30, window_seconds: int = 60
) -> None:
    user_id = getattr(request.state, "user_id", None) or (
        request.client.host if request.client else "unknown"
    )
    route_key = f"rl:{request.url.path}:{user_id}"

    if redis_client is not None:
        try:
            now = int(time.time())
            pipe = redis_client.pipeline()
            pipe.zremrangebyscore(route_key, 0, now - window_seconds)
            pipe.zadd(route_key, {str(now): now})
            pipe.zcard(route_key)
            pipe.expire(route_key, window_seconds)
            _, _, request_count, _ = await pipe.execute()
        except Exception:
            request_count = _memory_limiter.consume(route_key, limit, window_seconds)
    else:
        request_count = _memory_limiter.consume(route_key, limit, window_seconds)

    if request_count > limit:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait before retrying.",
        )
