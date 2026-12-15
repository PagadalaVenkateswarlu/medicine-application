from __future__ import annotations

from typing import Any, TypedDict


class MCPToolContract(TypedDict):
    name: str
    description: str
    inputSchema: dict[str, Any]


def tool_contract(
    *,
    name: str,
    description: str,
    properties: dict[str, Any],
    required: tuple[str, ...] = (),
) -> MCPToolContract:
    if not name or not description:
        raise ValueError("Tool name and description are required.")
    return {
        "name": name,
        "description": description,
        "inputSchema": {
            "type": "object",
            "properties": properties,
            "required": list(required),
            "additionalProperties": False,
        },
    }
