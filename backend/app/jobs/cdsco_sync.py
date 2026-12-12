from __future__ import annotations

import json
import math
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.kms_crypto import field_encryptor


def ingest_cdsco_recall_records(db: Session, recall_rows: list[dict]) -> None:
    for row in recall_rows:
        db.execute(
            text(
                """
                INSERT INTO cdsco_recall_registry (
                    batch_number, drug_name, manufacturer, reason, alert_date, synced_at
                )
                VALUES (:batch, :drug, :mfg, :reason, :alert_date, :now)
                ON CONFLICT (batch_number, drug_name)
                DO UPDATE SET reason = EXCLUDED.reason, synced_at = EXCLUDED.synced_at
                """
            ),
            {
                "batch": row["batch_number"].strip().upper(),
                "drug": row["drug_name"].strip(),
                "mfg": row["manufacturer"].strip(),
                "reason": row["reason"],
                "alert_date": row["alert_date"],
                "now": datetime.now(timezone.utc),
            },
        )
    db.execute(
        text(
            """
            UPDATE medicine_cabinet_items c
            SET safety_status = 'RECALLED_BATCH',
                safety_alert_note = r.reason
            FROM cdsco_recall_registry r
            WHERE UPPER(TRIM(c.batch_number)) = r.batch_number
            """
        )
    )
    db.commit()


def evaluate_checkout_safety(
    db: Session,
    user_id: str,
    cart_salts: list[str],
    patient_egfr: float | None,
) -> dict:
    if patient_egfr is None:
        biomarker_row = db.execute(
            text(
                """
                SELECT values_enc
                FROM patient_biomarkers
                WHERE subject_uid = :user_id
                ORDER BY created_at DESC, id DESC
                LIMIT 1
                """
            ),
            {"user_id": user_id},
        ).first()
        if biomarker_row is not None:
            try:
                decrypted_values = field_encryptor.decrypt_field(biomarker_row[0]) or ""
                stored_values = json.loads(decrypted_values)
            except (TypeError, ValueError, json.JSONDecodeError) as error:
                raise RuntimeError("The latest stored eGFR biomarker could not be read safely.") from error
            if not isinstance(stored_values, dict):
                raise RuntimeError("The latest stored biomarker record has an invalid shape.")
            egfr_entry = stored_values.get("egfr")
            if egfr_entry is None:
                stored_egfr = None
            elif isinstance(egfr_entry, dict):
                stored_egfr = egfr_entry.get("value")
                unit = egfr_entry.get("unit")
                if stored_egfr is not None:
                    normalized_unit = "".join(
                        character
                        for character in str(unit or "").casefold().replace("\u00b2", "2")
                        if character.isalnum()
                    )
                    if normalized_unit != "mlmin173m2":
                        raise RuntimeError("The latest stored eGFR biomarker has an unsupported unit.")
            else:
                raise RuntimeError("The latest stored eGFR biomarker has an invalid shape.")
            if stored_egfr is not None:
                if isinstance(stored_egfr, bool):
                    raise RuntimeError("The latest stored eGFR biomarker is invalid.")
                try:
                    parsed_egfr = float(stored_egfr)
                except (TypeError, ValueError) as error:
                    raise RuntimeError("The latest stored eGFR biomarker could not be read safely.") from error
            else:
                parsed_egfr = None
            if parsed_egfr is not None:
                if not math.isfinite(parsed_egfr) or not 0 <= parsed_egfr <= 250:
                    raise RuntimeError("The latest stored eGFR biomarker is outside the supported range.")
                patient_egfr = parsed_egfr

    alerts: list[dict] = []
    res = db.execute(
        text("SELECT DISTINCT medicine_name FROM medicine_cabinet_items WHERE subject_uid = :uid"),
        {"uid": user_id},
    )
    active_salts = [row[0] for row in res.fetchall() if row[0]]
    all_salts = list(set(cart_salts + active_salts))

    if len(all_salts) > 1:
        inter_res = db.execute(
            text(
                """
                SELECT salt_a, salt_b, severity, clinical_guidance
                FROM clinical_interaction_graph
                WHERE salt_a = ANY(:salts) AND salt_b = ANY(:salts)
                  AND severity IN ('CONTRAINDICATED', 'MAJOR')
                """
            ),
            {"salts": all_salts},
        )
        for row in inter_res.fetchall():
            alerts.append(
                {
                    "type": "INTERACTION",
                    "severity": row.severity,
                    "message": f"{row.salt_a} + {row.salt_b}: {row.clinical_guidance}",
                }
            )

    if patient_egfr is not None and patient_egfr < 45.0:
        renal_res = db.execute(
            text(
                """
                SELECT salt_name, egfr_cutoff, adjustment_note
                FROM renal_dosing_rules
                WHERE salt_name = ANY(:salts) AND egfr_cutoff >= :egfr
                """
            ),
            {"salts": cart_salts, "egfr": patient_egfr},
        )
        for row in renal_res.fetchall():
            alerts.append(
                {
                    "type": "RENAL_DOSE_FLAG",
                    "severity": "MAJOR",
                    "message": f"eGFR {patient_egfr}: {row.salt_name} — {row.adjustment_note}",
                }
            )
    return {
        "requires_pharmacist_review": len(alerts) > 0,
        "alerts": alerts,
    }
