import asyncio
import unittest

from fastapi import HTTPException
from starlette.requests import Request

from app.security import PerUserMutationLimiter


class MutationRateLimitTests(unittest.TestCase):
    def test_mutation_limit_is_applied_per_subject(self):
        limiter = PerUserMutationLimiter(limit=2, window_seconds=60)
        self.assertTrue(limiter.consume("subject-a", now=100))
        self.assertTrue(limiter.consume("subject-a", now=101))
        self.assertFalse(limiter.consume("subject-a", now=102))
        self.assertTrue(limiter.consume("subject-b", now=102))

    def test_mutation_limit_window_expires(self):
        limiter = PerUserMutationLimiter(limit=1, window_seconds=10)
        self.assertTrue(limiter.consume("subject", now=100))
        self.assertFalse(limiter.consume("subject", now=105))
        self.assertTrue(limiter.consume("subject", now=111))

    def test_distributed_limiter_returns_retry_after(self):
        from app.middleware.rate_limiter import distributed_rate_limit

        async def exercise():
            scope = {
                "type": "http",
                "method": "POST",
                "path": "/api/test-rate-limit",
                "headers": [(b"authorization", b"Bearer test-token")],
                "query_string": b"",
                "client": ("127.0.0.1", 12345),
                "server": ("test", 80),
                "scheme": "http",
            }
            request = Request(scope)
            await distributed_rate_limit(request, limit=1, window_seconds=60)
            try:
                await distributed_rate_limit(request, limit=1, window_seconds=60)
            except HTTPException as error:
                self.assertEqual(error.status_code, 429)
                self.assertIn("Retry-After", error.headers)
                return
            self.fail("The sliding-window limiter did not return 429.")

        asyncio.run(exercise())

    def test_ai_daily_quota_returns_retry_after(self):
        from app.middleware.rate_limiter import (
            _memory_ai_quota,
            consume_ai_daily_quota,
        )

        async def exercise():
            _memory_ai_quota.values.clear()
            scope = {
                "type": "http",
                "method": "POST",
                "path": "/api/ai/cited-guidance",
                "headers": [(b"authorization", b"Bearer quota-test-token")],
                "query_string": b"",
                "client": ("127.0.0.1", 12345),
                "server": ("test", 80),
                "scheme": "http",
            }
            request = Request(scope)
            import os

            os.environ["APP_ENV"] = "development"
            os.environ["AI_DAILY_CALL_QUOTA"] = "1"
            os.environ["AI_DAILY_TOKEN_QUOTA"] = "10"
            await consume_ai_daily_quota(request, estimated_tokens=5)
            try:
                await consume_ai_daily_quota(request, estimated_tokens=5)
            except HTTPException as error:
                self.assertEqual(error.status_code, 429)
                self.assertIn("Retry-After", error.headers)
                return
            self.fail("Daily AI quota did not return 429.")

        asyncio.run(exercise())


if __name__ == "__main__":
    unittest.main()
