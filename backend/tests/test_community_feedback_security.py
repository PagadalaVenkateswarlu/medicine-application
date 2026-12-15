import os
import unittest

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://test:test@localhost:5432/medicine")
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "test-project")
os.environ.setdefault("APP_ENV", "test")

from fastapi import HTTPException

from app.api.admin_feedback import require_mfa_admin
from app.api.feedback import scrub_contact_details
from app.auth import AuthenticatedUser


class CommunityFeedbackSecurityTests(unittest.TestCase):
    def test_post_submission_scrubs_email_and_indian_phone(self):
        scrubbed = scrub_contact_details(
            "Please call +91 9876543210 or email patient@example.com"
        )
        self.assertIn("[REDACTED_MOBILE]", scrubbed)
        self.assertIn("[REDACTED_EMAIL]", scrubbed)
        self.assertNotIn("9876543210", scrubbed)
        self.assertNotIn("patient@example.com", scrubbed)

    def test_admin_feedback_rejects_non_mfa_user(self):
        user = AuthenticatedUser(
            uid="admin",
            email="admin@example.com",
            name="Admin",
            role="platform_admin",
            mfa_verified=False,
        )
        with self.assertRaises(HTTPException) as caught:
            require_mfa_admin(user)
        self.assertEqual(caught.exception.status_code, 403)

    def test_admin_feedback_rejects_dev_bypass_identity(self):
        user = AuthenticatedUser(
            uid="dev-admin",
            email="dev-admin@example.com",
            name="Dev Admin",
            role="platform_admin",
            mfa_verified=True,
        )
        os.environ["APP_ENV"] = "development"
        os.environ["DEV_AUTH_BYPASS"] = "true"
        try:
            with self.assertRaises(HTTPException) as caught:
                require_mfa_admin(user)
            self.assertIn(caught.exception.status_code, (403, 401))
        finally:
            os.environ.pop("DEV_AUTH_BYPASS", None)
            os.environ["APP_ENV"] = "test"

    def test_admin_feedback_accepts_mfa_verified_platform_admin(self):
        user = AuthenticatedUser(
            uid="admin",
            email="admin@example.com",
            name="Admin",
            role="platform_admin",
            mfa_verified=True,
        )
        require_mfa_admin(user)
