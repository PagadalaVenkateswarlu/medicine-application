from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class AgentContext:
    tenant_id: str
    subject_id: str
    locale: str = "en-IN"
    purpose: str = "care_coordination"
    consent_granted: bool = False


class BaseHealthAgent(ABC):
    @property
    @abstractmethod
    def name(self) -> str:
        raise NotImplementedError

    @property
    @abstractmethod
    def purpose(self) -> str:
        raise NotImplementedError

    @abstractmethod
    async def run(self, payload: dict[str, Any], context: AgentContext) -> dict[str, Any]:
        raise NotImplementedError
