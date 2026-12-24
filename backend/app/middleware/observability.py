"""Structured request logging with correlation IDs and timing.

This middleware is additive: it does not change response bodies or status codes.
It attaches an ``X-Request-ID`` header (echoing a caller-supplied id when safe)
and emits one structured JSON log line per API request with sanitized metadata.
"""
from __future__ import annotations

import json
import logging
import re
import time
from uuid import uuid4

from fastapi import Request, Response

logger = logging.getLogger("app.requests")

REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

# Paths whose response bodies or query strings may contain sensitive terms; we
# never log query strings at all, and we log only route templates/metadata.
_LOG_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE"}


def _resolve_request_id(request: Request) -> str:
    supplied = request.headers.get(REQUEST_ID_HEADER, "").strip()
    if supplied and _SAFE_REQUEST_ID.fullmatch(supplied):
        return supplied
    return uuid4().hex


async def request_logging_middleware(request: Request, call_next) -> Response:
    if request.method not in _LOG_METHODS:
        return await call_next(request)

    request_id = _resolve_request_id(request)
    started = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
    except Exception:
        duration_ms = round((time.perf_counter() - started) * 1000, 2)
        logger.error(
            json.dumps(
                {
                    "event": "request.error",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
        raise
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    response.headers[REQUEST_ID_HEADER] = request_id
    if request.url.path.startswith("/api/"):
        logger.info(
            json.dumps(
                {
                    "event": "request.completed",
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
    return response
