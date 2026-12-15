import unittest

from app.api.feedback import scrub_contact_details


class FeedbackScrubbingTests(unittest.TestCase):
    def test_scrubs_email_and_indian_mobile_numbers(self):
        message = "Contact me at patient@example.com or +91 9876543210 or 9876543210"
        scrubbed = scrub_contact_details(message)
        self.assertIn("[REDACTED_EMAIL]", scrubbed)
        self.assertIn("[REDACTED_MOBILE]", scrubbed)
        self.assertNotIn("patient@example.com", scrubbed)
        self.assertNotIn("9876543210", scrubbed)

    def test_preserves_non_sensitive_feedback(self):
        self.assertEqual(
            scrub_contact_details("The language selector is easier to find."),
            "The language selector is easier to find.",
        )
