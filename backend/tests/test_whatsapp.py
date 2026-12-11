import json
import os
import unittest
from unittest.mock import patch

from app.whatsapp import send_order_update


class WhatsAppSenderTests(unittest.TestCase):
    def setUp(self):
        self.environment = patch.dict(
            os.environ,
            {
                "WHATSAPP_NOTIFICATION_MODE": "api",
                "APP_ENV": "staging",
                "WHATSAPP_ACCESS_TOKEN": "test-token",
                "WHATSAPP_PHONE_NUMBER_ID": "123456789",
                "WHATSAPP_GRAPH_API_VERSION": "v99.0",
                "WHATSAPP_ORDER_UPDATE_TEMPLATE": "generic_order_update",
                "WHATSAPP_TEMPLATE_LANGUAGE": "en",
            },
            clear=False,
        )
        self.environment.start()

    def tearDown(self):
        self.environment.stop()

    def test_sends_only_a_preapproved_fixed_template_without_body_parameters(self):
        class Response:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

        with patch("app.whatsapp.urllib.request.urlopen", return_value=Response()) as urlopen:
            self.assertEqual(send_order_update("+919876543210"), "accepted")

        request = urlopen.call_args.args[0]
        payload = json.loads(request.data)
        self.assertEqual(payload["to"], "+919876543210")
        self.assertEqual(payload["template"]["name"], "generic_order_update")
        self.assertNotIn("components", payload["template"])
        self.assertNotIn("body", payload)

    def test_missing_configuration_and_invalid_numbers_do_not_send(self):
        with patch.dict(os.environ, {"WHATSAPP_PHONE_NUMBER_ID": ""}), patch(
            "app.whatsapp.urllib.request.urlopen"
        ) as urlopen:
            self.assertEqual(send_order_update("+919876543210"), "not_configured")
            urlopen.assert_not_called()
        with patch("app.whatsapp.urllib.request.urlopen") as urlopen:
            self.assertEqual(send_order_update("9876543210"), "invalid_phone")
            urlopen.assert_not_called()

    def test_api_sending_stays_disabled_outside_staging_or_production(self):
        with patch.dict(os.environ, {"APP_ENV": "development"}), patch(
            "app.whatsapp.urllib.request.urlopen"
        ) as urlopen:
            self.assertEqual(send_order_update("+919876543210"), "local_only")
            urlopen.assert_not_called()

    def test_provider_failure_is_reported_without_raising(self):
        from urllib.error import URLError

        with patch("app.whatsapp.urllib.request.urlopen", side_effect=URLError("unavailable")):
            self.assertEqual(send_order_update("+919876543210"), "failed")


if __name__ == "__main__":
    unittest.main()
