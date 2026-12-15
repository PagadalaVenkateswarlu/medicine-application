from __future__ import annotations

from typing import Any

from app.AI.base import AgentContext, BaseHealthAgent
from app.AI.guards import apply_pre_llm_guard, redact_pii
from app.AI.quota import consume_tenant_ai_quota
from app.AI.audit import minimized_audit_event


class HealthAgentGateway:
    def __init__(self) -> None:
        self._agents: dict[str, BaseHealthAgent] = {}

    def register(self, agent: BaseHealthAgent) -> None:
        if not isinstance(agent, BaseHealthAgent):
            raise TypeError("Only BaseHealthAgent implementations can be registered.")
        self._agents[agent.name] = agent

    def get(self, name: str) -> BaseHealthAgent | None:
        return self._agents.get(name)

    async def invoke(
        self,
        name: str,
        payload: dict[str, Any],
        context: AgentContext,
        *,
        estimated_tokens: int = 100,
    ) -> dict[str, Any]:
        emergency = apply_pre_llm_guard(str(payload.get("message", "")))
        if emergency is not None:
            return emergency

        await consume_tenant_ai_quota(
            tenant_id=context.tenant_id,
            estimated_tokens=estimated_tokens,
        )
        agent = self._agents.get(name)
        if agent is None:
            return {
                "status": "unavailable",
                "pipeline_stopped": True,
                "disclaimer": "This health agent is not registered or enabled.",
            }

        sanitized_payload = {
            key: redact_pii(str(value)) if isinstance(value, str) else value
            for key, value in payload.items()
        }
        result = await agent.run(sanitized_payload, context)
        result["audit"] = minimized_audit_event(
            tenant_id=context.tenant_id,
            subject_id=context.subject_id,
            action=agent.name,
            result=str(result.get("status", "completed")),
        )
        return result


gateway = HealthAgentGateway()
