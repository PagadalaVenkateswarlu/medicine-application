import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.system_readiness import (
    _TENANT_TABLES,
    _postgres_rls_status,
    get_system_readiness,
)
from app.auth import AuthenticatedUser
from app.main import app


class _Rows:
    def __init__(self, rows):
        self._rows = rows

    def mappings(self):
        return self

    def one(self):
        return self._rows[0]

    def all(self):
        return self._rows


class _RlsDb:
    def execute(self, statement, _params=None):
        sql = str(statement)
        if "pg_roles" in sql:
            return _Rows([{"role_name": "app_runtime", "rolbypassrls": False}])
        if "pg_class" in sql:
            return _Rows(
                [
                    {
                        "relname": name,
                        "relrowsecurity": True,
                        "relforcerowsecurity": True,
                    }
                    for name in _TENANT_TABLES
                ]
            )
        return _Rows([{"tablename": name, "tenant_scoped": True} for name in _TENANT_TABLES])


def _platform_admin(*, mfa_verified=True):
    return AuthenticatedUser(
        role="platform_admin",
        uid="admin-1",
        email="admin@example.test",
        name=None,
        mfa_verified=mfa_verified,
    )


def test_postgres_readiness_requires_runtime_role_and_forced_tenant_policies():
    result = _postgres_rls_status(_RlsDb())

    assert result["ready"] is True
    assert result["runtime_role"] is True
    assert result["bypass_rls"] is False
    assert result["tenant_tables_missing_or_unforced"] == []


def test_system_readiness_rejects_platform_admin_without_mfa():
    with pytest.raises(HTTPException) as raised:
        asyncio.run(get_system_readiness(_platform_admin(mfa_verified=False), SimpleNamespace()))

    assert raised.value.status_code == 403


def test_system_readiness_reports_dependency_status_without_exposing_store_ids():
    with (
        patch(
            "app.api.system_readiness._postgres_rls_status",
            return_value={"ready": True},
        ),
        patch(
            "app.api.system_readiness._verified_store_status",
            return_value={"ready": True, "configured_count": 1, "database_match_count": 1},
        ),
        patch(
            "app.api.system_readiness._redis_status",
            new=AsyncMock(return_value={"ready": True, "configured": True}),
        ),
        patch(
            "app.api.system_readiness._kms_status",
            new=AsyncMock(return_value={"ready": True, "configured": True, "key_enabled": True}),
        ),
    ):
        response = asyncio.run(get_system_readiness(_platform_admin(), SimpleNamespace()))

    assert response["status"] == "ready"
    assert response["checks"]["redis"]["ready"] is True
    assert "store_ids" not in str(response)
    assert "checked_by_user" not in response


def test_system_readiness_route_requires_authentication():
    response = TestClient(app).get("/api/system/readiness")
    assert response.status_code == 401
