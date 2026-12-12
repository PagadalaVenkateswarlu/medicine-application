from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_platform_admin
from app.database import get_platform_admin_db
from app.feature_flags import require_feature

router = APIRouter(prefix="/api/admin/pharmacovigilance", tags=["pharmacovigilance"])


def require_mfa_claim(user: AuthenticatedUser) -> None:
    if not user.mfa_verified:
        raise HTTPException(status_code=403, detail="Multi-factor authentication is required.")


def build_signal_report(
    grouped_reports: list[dict[str, Any]],
    recall_rows: list[dict[str, Any]],
) -> list[dict[str, object]]:
    recalls_by_batch = {
        str(row["batch_number"]).strip().upper(): row
        for row in recall_rows
        if row.get("batch_number")
    }
    signals: list[dict[str, object]] = []
    for row in grouped_reports:
        count = int(row.get("report_count") or 0)
        salt = str(row.get("salt_key") or "").strip()
        batch = str(row.get("batch_number") or "").strip().upper()
        cluster_basis = str(row.get("cluster_basis") or ("salt" if salt else "batch"))
        if count < 2 or not (salt or batch):
            continue
        recall = recalls_by_batch.get(batch)
        signals.append(
            {
                "signal_type": "ADVERSE_REACTION_CLUSTER",
                "cluster_basis": cluster_basis,
                "salt": salt or None,
                "batch_number": batch or None,
                "report_count": count,
                "time_window_days": 30,
                "cdsco_recall_link": (
                    {
                        "drug_name": str(recall["drug_name"]),
                        "alert_date": str(recall["alert_date"]),
                    }
                    if recall
                    else None
                ),
                "pii_included": False,
            }
        )
    return sorted(
        signals,
        key=lambda signal: (
            str(signal["salt"] or ""),
            str(signal["batch_number"] or ""),
        ),
    )


def _synthetic_report() -> list[dict[str, object]]:
    return [
        {
            "signal_type": "ADVERSE_REACTION_CLUSTER",
            "salt": "Synthetic test salt",
            "batch_number": "SYN-TEST-BATCH",
            "report_count": 2,
            "time_window_days": 30,
            "cdsco_recall_link": None,
            "pii_included": False,
            "synthetic": True,
        }
    ]


@router.get("/signals")
def get_pharmacovigilance_signals(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, object]:
    require_feature("medicine_recall_admin")
    require_mfa_claim(user)

    grouped_rows = db.execute(
        text(
            """
            SELECT 'salt' AS cluster_basis, salt_key, NULL::text AS batch_number,
                   COUNT(*) AS report_count
            FROM clinical_escalation_queue
            WHERE signal_kind = 'ADVERSE_REACTION'
              AND created_at >= NOW() - INTERVAL '30 days'
              AND salt_key IS NOT NULL
            GROUP BY salt_key
            HAVING COUNT(*) >= 2
            UNION ALL
            SELECT 'batch' AS cluster_basis, NULL::text AS salt_key, batch_number,
                   COUNT(*) AS report_count
            FROM clinical_escalation_queue
            WHERE signal_kind = 'ADVERSE_REACTION'
              AND created_at >= NOW() - INTERVAL '30 days'
              AND batch_number IS NOT NULL
            GROUP BY batch_number
            HAVING COUNT(*) >= 2
            ORDER BY report_count DESC
            LIMIT 100
            """
        )
    ).mappings().all()
    grouped_reports = [dict(row) for row in grouped_rows]
    batches = sorted(
        {str(row["batch_number"]).strip().upper() for row in grouped_reports if row.get("batch_number")}
    )
    recalls: list[dict[str, Any]] = []
    if batches:
        recall_rows = db.execute(
            text(
                """
                SELECT batch_number, drug_name, alert_date
                FROM cdsco_recall_registry
                WHERE UPPER(TRIM(batch_number)) = ANY(:batches)
                """
            ),
            {"batches": batches},
        ).mappings().all()
        recalls = [dict(row) for row in recall_rows]

    signals = build_signal_report(grouped_reports, recalls)
    synthetic = False
    if not signals and os.environ.get("APP_ENV", "production").strip().casefold() == "development":
        signals = _synthetic_report()
        synthetic = True
    if not synthetic and signals:
        report_payload = {
            "report_type": "PvPI_DRAFT_SIGNAL_REPORT",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "signals": signals,
            "pii_included": False,
        }
        encoded_report = json.dumps(report_payload, sort_keys=True, separators=(",", ":"))
        stable_report = json.dumps(
            {"report_type": report_payload["report_type"], "signals": signals},
            sort_keys=True,
            separators=(",", ":"),
        )
        signal_key = hashlib.sha256(stable_report.encode("utf-8")).hexdigest()
        db.execute(
            text(
                """
                INSERT INTO pharmacovigilance_signals (signal_key, report_json)
                VALUES (:signal_key, CAST(:report_json AS jsonb))
                ON CONFLICT (signal_key) DO NOTHING
                """
            ),
            {"signal_key": signal_key, "report_json": encoded_report},
        )
        db.commit()
    return {
        "report_type": "PvPI_DRAFT_SIGNAL_REPORT",
        "synthetic": synthetic,
        "pii_included": False,
        "minimum_cluster_size": 2,
        "signals": signals,
        "disclaimer": "Preliminary, PII-free draft signals for qualified human review; not a causality finding or regulatory report.",
    }
