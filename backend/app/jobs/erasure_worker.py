from __future__ import annotations

import hashlib
import json
import logging
import os
from datetime import datetime, timezone
from uuid import UUID, uuid4

import firebase_admin.auth as firebase_admin_auth
from firebase_admin.exceptions import FirebaseError
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import get_identity_platform_app

logger = logging.getLogger(__name__)


class ErasureExecutionConfigurationError(RuntimeError):
    pass


class IdentityAccountDisableError(RuntimeError):
    pass


def _execution_mode() -> str:
    mode = os.environ.get("ERASURE_EXECUTION_MODE", "dry_run").strip().casefold()
    if mode not in {"dry_run", "enforce"}:
        raise ErasureExecutionConfigurationError(
            "ERASURE_EXECUTION_MODE must be dry_run or enforce."
        )
    return mode


def _require_enforce_approval() -> None:
    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    approved = os.environ.get("RETENTION_POLICY_APPROVED", "false").strip().casefold()
    if environment not in {"staging", "production"} or approved not in {
        "1",
        "true",
        "yes",
        "on",
    }:
        raise ErasureExecutionConfigurationError(
            "Enforced erasure requires staging or production and RETENTION_POLICY_APPROVED=true."
        )


def _set_erasure_context(db: Session, user_id: str) -> None:
    db.execute(
        text(
            "SELECT set_config('app.user_id', :user_id, true), "
            "set_config('app.actor_id', :user_id, true)"
        ),
        {"user_id": user_id},
    )


def _record_counts(db: Session, user_id: str) -> dict[str, int]:
    queries = {
        "online_orders_contact_anonymization": (
            "SELECT count(*) FROM online_orders WHERE customer_uid = :user_id"
        ),
        "store_chat_messages": (
            "SELECT count(*) FROM store_chat_messages WHERE customer_uid = :user_id"
        ),
        "caregiver_links": (
            "SELECT count(*) FROM caregiver_links "
            "WHERE patient_uid = :user_id OR caregiver_uid = :user_id"
        ),
        "user_medicine_cabinet": (
            "SELECT count(*) FROM medicine_cabinet_items WHERE subject_uid = :user_id"
        ),
        "patient_biomarkers": (
            "SELECT count(*) FROM patient_biomarkers WHERE subject_uid = :user_id"
        ),
        "patient_vitals_logs": (
            "SELECT count(*) FROM patient_vitals_logs WHERE subject_uid = :user_id"
        ),
        "insurance_precheck_logs": (
            "SELECT count(*) FROM insurance_precheck_logs WHERE subject_uid = :user_id"
        ),
        "user_push_devices": (
            "SELECT count(*) FROM push_devices WHERE subject_uid = :user_id"
        ),
        "shipments": "SELECT count(*) FROM shipments WHERE customer_uid = :user_id",
    }
    return {
        name: int(db.execute(text(query), {"user_id": user_id}).scalar_one())
        for name, query in queries.items()
    }


def _append_receipt(
    db: Session,
    *,
    request_id: UUID,
    user_id: str,
    counts: dict[str, int],
    dry_run: bool,
) -> str:
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtext(:subject_uid))"),
        {"subject_uid": user_id},
    )
    previous_hash = db.execute(
        text(
            """
            SELECT receipt_hash
            FROM privacy_request_log
            WHERE subject_uid = :subject_uid
              AND receipt_hash IS NOT NULL
            ORDER BY id DESC
            LIMIT 1
            """
        ),
        {"subject_uid": user_id},
    ).scalar_one_or_none()
    created_at = datetime.now(timezone.utc).isoformat()
    receipt_payload = {
        "request_id": str(request_id),
        "subject_uid": user_id,
        "dry_run": dry_run,
        "created_at": created_at,
        "previous_receipt_hash": previous_hash,
        "itemized_counts": counts,
    }
    receipt_hash = hashlib.sha256(
        json.dumps(receipt_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    db.execute(
        text(
            """
            INSERT INTO privacy_request_log (
                owner_id, subject_uid, request_type, verification_method,
                records_anonymized, itemized_counts, previous_receipt_hash,
                receipt_hash, dry_run, completed_at
            )
            VALUES (
                NULL, :subject_uid, 'dpdp_erasure', 'identity_platform',
                :records_anonymized, CAST(:itemized_counts AS jsonb),
                :previous_receipt_hash, :receipt_hash, :dry_run, :completed_at
            )
            """
        ),
        {
            "subject_uid": user_id,
            "records_anonymized": (
                0
                if dry_run
                else counts["online_orders_contact_anonymization"] + counts["shipments"]
            ),
            "itemized_counts": json.dumps(counts, sort_keys=True, separators=(",", ":")),
            "previous_receipt_hash": previous_hash,
            "receipt_hash": receipt_hash,
            "dry_run": dry_run,
            "completed_at": created_at,
        },
    )
    return receipt_hash


def _release_reserved_stock(db: Session, user_id: str, replacement_uid: str) -> None:
    db.execute(
        text(
            "SELECT set_config('app.erasure_subject_uid', :subject_uid, true), "
            "set_config('app.erasure_replacement_uid', :replacement_uid, true)"
        ),
        {"subject_uid": user_id, "replacement_uid": replacement_uid},
    )
    reserved_orders = db.execute(
        text(
            """
            SELECT id, owner_id, items
            FROM online_orders
            WHERE customer_uid = :user_id AND stock_reserved IS TRUE
            FOR UPDATE
            """
        ),
        {"user_id": user_id},
    ).mappings().all()
    for order in reserved_orders:
        items = order["items"]
        if not isinstance(items, list):
            raise RuntimeError("Reserved order items have an invalid format; erasure was rolled back.")
        for item in items:
            if not isinstance(item, dict):
                raise RuntimeError("Reserved order item has an invalid format; erasure was rolled back.")
            try:
                medicine_id = int(item.get("drug_id", item.get("medicine_id")))
                quantity = int(item.get("quantity"))
            except (TypeError, ValueError) as error:
                raise RuntimeError("Reserved order quantities could not be verified; erasure was rolled back.") from error
            if medicine_id <= 0 or quantity <= 0:
                raise RuntimeError("Reserved order quantities are invalid; erasure was rolled back.")
            db.execute(
                text(
                    "SELECT set_config('app.erasure_order_id', :order_id, true), "
                    "set_config('app.erasure_medicine_id', :medicine_id, true)"
                ),
                {"order_id": str(order["id"]), "medicine_id": str(medicine_id)},
            )
            result = db.execute(
                text(
                    """
                    UPDATE medicines
                    SET reserved_qty = reserved_qty - :quantity
                    WHERE id = :medicine_id
                      AND owner_id = :owner_id
                      AND reserved_qty >= :quantity
                    """
                ),
                {
                    "quantity": quantity,
                    "medicine_id": medicine_id,
                    "owner_id": order["owner_id"],
                },
            )
            if result.rowcount != 1:
                raise RuntimeError("Reserved stock could not be reconciled; erasure was rolled back.")


def _anonymize_and_delete(db: Session, user_id: str, replacement_uid: str) -> None:
    _release_reserved_stock(db, user_id, replacement_uid)
    db.execute(
        text(
            """
            UPDATE online_orders
            SET customer_uid = :replacement_uid,
                customer_email = '',
                customer_name = '',
                customer_phone = '',
                delivery_address = '',
                customer_name_enc = NULL,
                customer_phone_enc = NULL,
                delivery_address_enc = NULL,
                screenshot_data = NULL,
                stock_reserved = false,
                updated_at = :now
            WHERE customer_uid = :user_id
            """
        ),
        {
            "user_id": user_id,
            "replacement_uid": replacement_uid,
            "now": datetime.now(timezone.utc),
        },
    )
    db.execute(
        text(
            """
            UPDATE shipments
            SET customer_uid = :replacement_uid, updated_at = :now
            WHERE customer_uid = :user_id
            """
        ),
        {
            "user_id": user_id,
            "replacement_uid": replacement_uid,
            "now": datetime.now(timezone.utc),
        },
    )
    db.execute(
        text(
            "DELETE FROM store_chat_messages "
            "WHERE customer_uid = :user_id"
        ),
        {"user_id": user_id},
    )
    db.execute(
        text(
            "DELETE FROM caregiver_links "
            "WHERE patient_uid = :user_id OR caregiver_uid = :user_id"
        ),
        {"user_id": user_id},
    )
    db.execute(
        text("DELETE FROM medicine_cabinet_items WHERE subject_uid = :user_id"),
        {"user_id": user_id},
    )
    db.execute(
        text("DELETE FROM patient_biomarkers WHERE subject_uid = :user_id"),
        {"user_id": user_id},
    )
    db.execute(
        text("DELETE FROM patient_vitals_logs WHERE subject_uid = :user_id"),
        {"user_id": user_id},
    )
    db.execute(
        text("DELETE FROM insurance_precheck_logs WHERE subject_uid = :user_id"),
        {"user_id": user_id},
    )
    db.execute(
        text("DELETE FROM push_devices WHERE subject_uid = :user_id"),
        {"user_id": user_id},
    )


def _disable_identity_account(user_id: str) -> None:
    try:
        firebase_admin_auth.update_user(
            user_id,
            disabled=True,
            app=get_identity_platform_app(),
        )
    except (FirebaseError, RuntimeError, ValueError) as error:
        logger.exception("Identity Platform account disable failed for an erasure request.")
        raise IdentityAccountDisableError(
            "Erasure data changes completed, but Identity Platform account disable failed; retry the erasure worker."
        ) from error


def execute_dpdp_erasure(
    db: Session,
    user_id: str,
    dry_run: bool = True,
) -> dict[str, object]:
    mode = _execution_mode()
    if not dry_run and mode != "enforce":
        raise ErasureExecutionConfigurationError(
            "Destructive erasure is disabled unless ERASURE_EXECUTION_MODE=enforce."
        )
    if not dry_run:
        _require_enforce_approval()
    _set_erasure_context(db, user_id)
    request = db.execute(
        text(
            """
            SELECT id, status, identity_disable_status
            FROM customer_erasure_requests
            WHERE subject_uid = :user_id
            ORDER BY created_at DESC
            LIMIT 1
            FOR UPDATE
            """
        ),
        {"user_id": user_id},
    ).mappings().first()
    if request is None:
        raise ValueError("A confirmed self-erasure request is required before execution.")

    if (
        not dry_run
        and request["status"] == "completed"
        and request["identity_disable_status"] == "pending"
    ):
        db.commit()
        _disable_identity_account(user_id)
        db.execute(
            text(
                """
                UPDATE customer_erasure_requests
                SET identity_disable_status = 'disabled'
                WHERE id = :request_id AND subject_uid = :user_id
                """
            ),
            {"request_id": request["id"], "user_id": user_id},
        )
        db.commit()
        return {
            "request_id": str(request["id"]),
            "status": "completed",
            "dry_run": False,
            "identity_account_disabled": True,
            "itemized_counts": {},
        }

    try:
        counts = _record_counts(db, user_id)
        if dry_run:
            receipt_hash = _append_receipt(
                db,
                request_id=request["id"],
                user_id=user_id,
                counts=counts,
                dry_run=True,
            )
            db.commit()
            return {
                "request_id": str(request["id"]),
                "status": "pending_policy_review",
                "dry_run": True,
                "deleted": False,
                "identity_account_disabled": False,
                "itemized_counts": counts,
                "receipt_hash": receipt_hash,
            }

        replacement_uid = f"erased:{uuid4().hex}"
        _anonymize_and_delete(db, user_id, replacement_uid)
        receipt_hash = _append_receipt(
            db,
            request_id=request["id"],
            user_id=user_id,
            counts=counts,
            dry_run=False,
        )
        db.execute(
            text(
                """
                UPDATE customer_erasure_requests
                SET status = 'completed', identity_disable_status = 'pending'
                WHERE id = :request_id AND subject_uid = :user_id
                """
            ),
            {"request_id": request["id"], "user_id": user_id},
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    _disable_identity_account(user_id)
    db.execute(
        text(
            """
            UPDATE customer_erasure_requests
            SET identity_disable_status = 'disabled'
            WHERE id = :request_id AND subject_uid = :user_id
            """
        ),
        {"request_id": request["id"], "user_id": user_id},
    )
    db.commit()
    return {
        "request_id": str(request["id"]),
        "status": "completed",
        "dry_run": False,
        "deleted": True,
        "identity_account_disabled": True,
        "itemized_counts": counts,
        "receipt_hash": receipt_hash,
    }
