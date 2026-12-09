import os
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://test:test@localhost:5432/medicine"
)
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "test-project")
os.environ.setdefault("APP_ENV", "test")

from app.main import RagQueryInput, answer_with_sources


class RagHandoffTests(unittest.TestCase):
    def setUp(self):
        self.user = SimpleNamespace(uid="customer-test")

    def test_emergency_query_skips_pharmacy_and_support_retrieval(self):
        db = Mock()
        with (
            patch("app.main.require_feature"),
            patch("app.main.new_trace", return_value=("emergency-trace", None)),
        ):
            result = answer_with_sources(
                RagQueryInput(query="I may have taken an overdose"),
                self.user,
                db,
            )

        self.assertTrue(result["handoff"])
        self.assertEqual(result["handoff_reason"], "emergency")
        self.assertIn("Do not wait", result["answer"])
        db.scalars.assert_not_called()

    def test_health_question_is_handed_to_pharmacist_without_retrieval(self):
        db = Mock()
        with (
            patch("app.main.require_feature"),
            patch("app.main.new_trace", return_value=("clinical-trace", None)),
        ):
            result = answer_with_sources(
                RagQueryInput(query="What dose should I take for a fever?"),
                self.user,
                db,
            )

        self.assertTrue(result["handoff"])
        self.assertEqual(result["handoff_reason"], "clinical_question")
        self.assertIn("licensed pharmacist", result["answer"])
        db.scalars.assert_not_called()

    def test_app_help_answer_comes_from_reviewed_sources(self):
        db = Mock()
        db.scalars.return_value.all.return_value = []
        with (
            patch("app.main.require_feature"),
            patch("app.main.new_trace", return_value=("help-trace", None)),
        ):
            result = answer_with_sources(
                RagQueryInput(query="How do I find a medicine?"),
                self.user,
                db,
            )

        self.assertFalse(result["handoff"])
        self.assertEqual(result["processing"], "on_server_retrieval_only")
        self.assertTrue(result["sources"])
        self.assertEqual(result["sources"][0]["source"], "Customer help guide")
        self.assertTrue(result["citations"])


if __name__ == "__main__":
    unittest.main()
