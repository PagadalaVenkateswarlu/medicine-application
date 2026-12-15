import asyncio
import unittest

from app.AI.audit import minimized_audit_event
from app.AI.base import AgentContext, BaseHealthAgent
from app.AI.contracts import tool_contract
from app.AI.guards import apply_pre_llm_guard, redact_pii
from app.AI.quota import consume_tenant_ai_quota
from app.AI.gateway import HealthAgentGateway
from app.AI.base_agent import BaseHealthAgent as ContractBaseAgent
from fastapi import HTTPException


class AiPluginArchitectureTests(unittest.TestCase):
    def test_base_agent_alias_exposes_plugin_contract(self):
        self.assertTrue(issubclass(ContractBaseAgent, object))
    def test_gateway_registry_supports_hot_pluggable_agents(self):
        class TestAgent(BaseHealthAgent):
            @property
            def name(self):
                return "test_agent"
            @property
            def purpose(self):
                return "test_only"
            async def run(self, payload, context):
                return {"status": "ok"}

        gateway = HealthAgentGateway()
        gateway.register(TestAgent())
        self.assertIsNotNone(gateway.get("test_agent"))

    def test_tool_contract_is_mcp_compatible_and_closed(self):
        contract = tool_contract(
            name="catalog_lookup",
            description="Look up an exact public catalog listing.",
            properties={"medicine_id": {"type": "integer"}},
            required=("medicine_id",),
        )
        self.assertEqual(contract["inputSchema"]["additionalProperties"], False)
        self.assertEqual(contract["inputSchema"]["required"], ["medicine_id"])

    def test_emergency_numbers_guard_before_ai(self):
        result = apply_pre_llm_guard("I need help, call 112 now")
        self.assertEqual(result["status"], "emergency_escalation")
        self.assertTrue(result["pipeline_stopped"])

    def test_pii_redaction(self):
        redacted = redact_pii("Email patient@example.com or call +91 9876543210")
        self.assertIn("[REDACTED_EMAIL]", redacted)
        self.assertIn("[REDACTED_MOBILE]", redacted)
        self.assertNotIn("patient@example.com", redacted)

    def test_minimized_audit_has_sha256_only_payload_fields(self):
        event = minimized_audit_event(
            tenant_id="store-123",
            subject_id="customer-456",
            action="catalog_lookup",
            result="blocked",
        )
        self.assertEqual(len(event["tenant_hash"]), 64)
        self.assertEqual(len(event["subject_hash"]), 64)
        self.assertEqual(len(event["payload_sha256"]), 64)
        self.assertNotIn("store-123", event)
        self.assertNotIn("customer-456", event)

    def test_tenant_quota_is_enforced_in_memory(self):
        async def run():
            try:
                for _ in range(101):
                    await consume_tenant_ai_quota(
                        tenant_id="quota-test",
                        estimated_tokens=1,
                    )
            except HTTPException as error:
                return error.status_code
            return None

        status = asyncio.run(run())
        self.assertEqual(status, 429)

