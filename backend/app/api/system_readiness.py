from __future__ import annotations

import asyncio
import logging
import os
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_platform_admin
from app.core.kms_crypto import field_encryptor
from app.database import get_platform_admin_db
from app.middleware.rate_limiter import redis_client

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/system", tags=["system readiness"])
_TENANT_TABLES = ("stores", "medicines", "sales", "purchases", "medicine_batches")


def _postgres_rls_status(db: Session) -> dict[str, object]:
    role = db.execute(
        text(
            """
            SELECT current_user AS role_name, role.rolbypassrls
            FROM pg_roles AS role
            WHERE role.rolname = current_user
            """
        )
    ).mappings().one()
    tables = db.execute(
        text(
            """
            SELECT relation.relname,
                   relation.relrowsecurity,
                   relation.relforcerowsecurity
            FROM pg_class AS relation
            JOIN pg_namespace AS namespace
              ON namespace.oid = relation.relnamespace
            WHERE namespace.nspname = 'public'
              AND relation.relkind = 'r'
              AND relation.relname = ANY(:table_names)
            """
        ),
        {"table_names": list(_TENANT_TABLES)},
    ).mappings().all()
    policies = db.execute(
        text(
            """
            SELECT policy.tablename,
                   bool_or(
                       ('public' = ANY(policy.roles)
                        OR 'app_runtime' = ANY(policy.roles))
                       AND position(
                           'app.user_id' IN
                           (coalesce(policy.qual, '') || coalesce(policy.with_check, ''))
                       ) > 0
                   ) AS tenant_scoped
            FROM pg_policies AS policy
            WHERE policy.schemaname = 'public'
              AND policy.tablename = ANY(:table_names)
            GROUP BY policy.tablename
            """
        ),
        {"table_names": list(_TENANT_TABLES)},
    ).mappings().all()
    by_name = {row["relname"]: row for row in tables}
    tenant_policies = {row["tablename"]: bool(row["tenant_scoped"]) for row in policies}
    missing = [
        name
        for name in _TENANT_TABLES
        if name not in by_name
        or not by_name[name]["relrowsecurity"]
        or not by_name[name]["relforcerowsecurity"]
        or not tenant_policies.get(name, False)
    ]
    runtime_role = role["role_name"] == "app_runtime" and not role["rolbypassrls"]
    return {
        "ready": runtime_role and not missing,
        "runtime_role": role["role_name"] == "app_runtime",
        "bypass_rls": bool(role["rolbypassrls"]),
        "tenant_tables_checked": len(_TENANT_TABLES),
        "tenant_tables_missing_or_unforced": missing,
    }


def _configured_public_store_ids() -> tuple[str, ...]:
    return tuple(
        dict.fromkeys(
            value.strip()
            for value in os.environ.get("VERIFIED_PUBLIC_STORE_IDS", "").split(",")
            if value.strip()
        )
    )


def _verified_store_status(
    db: Session,
    store_ids: tuple[str, ...],
) -> dict[str, object]:
    if not store_ids:
        return {
            "ready": False,
            "configured_count": 0,
            "database_match_count": 0,
        }
    matches = 0
    for store_id in store_ids:
        db.execute(
            text("SELECT set_config('app.admin_store_id', :store_id, true)"),
            {"store_id": store_id},
        )
        found = db.execute(
            text("SELECT id FROM public.stores WHERE id = :store_id"),
            {"store_id": store_id},
        ).first()
        if found is not None:
            matches += 1
    return {
        "ready": matches == len(store_ids),
        "configured_count": len(store_ids),
        "database_match_count": matches,
    }


async def _redis_status() -> dict[str, object]:
    if redis_client is None:
        return {"ready": False, "configured": False}
    try:
        response = await asyncio.wait_for(redis_client.ping(), timeout=2.0)
    except Exception:
        logger.exception("Redis readiness check failed.")
        return {"ready": False, "configured": True}
    return {"ready": bool(response), "configured": True}


async def _kms_status() -> dict[str, object]:
    client = field_encryptor.client
    key_name = field_encryptor.key_name
    if client is None or not key_name:
        return {"ready": False, "configured": False}

    def get_key() -> Any:
        return client.get_crypto_key(request={"name": key_name})

    try:
        crypto_key = await asyncio.wait_for(asyncio.to_thread(get_key), timeout=4.0)
    except Exception:
        logger.exception("Cloud KMS readiness check failed.")
        return {"ready": False, "configured": True}
    try:
        key_enabled = int(crypto_key.state) == 1
    except (AttributeError, TypeError, ValueError):
        key_enabled = False
    return {"ready": key_enabled, "configured": True, "key_enabled": key_enabled}


@router.get("/readiness")
async def get_system_readiness(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, object]:
    if not user.mfa_verified:
        raise HTTPException(
            status_code=403,
            detail="Verified multi-factor authentication is required for readiness diagnostics.",
        )

    try:
        postgres = _postgres_rls_status(db)
        store_ids = _configured_public_store_ids()
        stores = _verified_store_status(db, store_ids)
    except SQLAlchemyError:
        logger.exception("PostgreSQL readiness diagnostics failed.")
        db.rollback()
        postgres = {"ready": False, "error": "diagnostic_query_failed"}
        stores = {
            "ready": False,
            "configured_count": len(_configured_public_store_ids()),
            "database_match_count": 0,
        }

    redis, kms = await asyncio.gather(_redis_status(), _kms_status())
    checks = {
        "postgres_rls": postgres,
        "redis": redis,
        "cloud_kms": kms,
        "verified_public_stores": stores,
    }
    all_ready = all(bool(check["ready"]) for check in checks.values())
    return {
        "status": "ready" if all_ready else "degraded",
        "checks": checks,
        "checked_by_role": "platform_admin",
    }
