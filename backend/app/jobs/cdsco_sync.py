from __future__ import annotations

import json
import math
import csv
import io
import re
from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.kms_crypto import field_encryptor


def parse_cdsco_recall_notice(payload: dict) -> dict:
    required = ("batch_number", "drug_name", "manufacturer", "reason", "alert_date")
    missing = [key for key in required if not payload.get(key)]
    if missing:
        raise ValueError(f"CDSCO recall missing required fields: {', '.join(missing)}")
    batch = str(payload["batch_number"]).strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9/-]{2,31}", batch):
        raise ValueError("CDSCO batch_number has an invalid format.")
    return {
        "batch_number": batch,
        "drug_name": str(payload["drug_name"]).strip(),
        "manufacturer": str(payload["manufacturer"]).strip(),
        "reason": str(payload["reason"]).strip(),
        "alert_date": payload["alert_date"],
    }


def parse_jan_aushadhi_mrp_csv(csv_text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(csv_text))
    required = {"generic_name", "strength", "dosage_form", "mrp"}
    if reader.fieldnames is None or not required.issubset(set(reader.fieldnames)):
        raise ValueError("Jan Aushadhi CSV is missing required columns.")
    parsed: list[dict] = []
    for row in reader:
        try:
            mrp = float(str(row["mrp"]).replace(",", "").strip())
        except (TypeError, ValueError) as error:
            raise ValueError("Jan Aushadhi MRP must be numeric.") from error
        if not math.isfinite(mrp) or mrp < 0:
            raise ValueError("Jan Aushadhi MRP is invalid.")
        parsed.append(
            {
                "generic_name": str(row["generic_name"]).strip(),
                "strength": str(row["strength"]).strip(),
                "dosage_form": str(row["dosage_form"]).strip(),
                "mrp": mrp,
            }
        )
    return parsed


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


def find_store_batch_recall_matches(
    db: Session,
    owner_id: str,
) -> list[dict]:
    rows = db.execute(
        text(
            """
            SELECT medicine.id, medicine.name, medicine.batch_number,
                   recall.drug_name, recall.manufacturer, recall.reason,
                   recall.alert_date
            FROM medicines medicine
            JOIN cdsco_recall_registry recall
              ON UPPER(TRIM(medicine.batch_number)) = UPPER(TRIM(recall.batch_number))
            WHERE medicine.owner_id = :owner_id
              AND medicine.batch_number IS NOT NULL
            ORDER BY recall.alert_date DESC, medicine.name, medicine.id
            """
        ),
        {"owner_id": owner_id},
    ).mappings().all()
    return [
        {
            "medicine_id": int(row["id"]),
            "medicine_name": row["name"],
            "batch_number": row["batch_number"],
            "drug_name": row["drug_name"],
            "manufacturer": row["manufacturer"],
            "reason": row["reason"],
            "alert_date": (
                row["alert_date"].isoformat()
                if hasattr(row["alert_date"], "isoformat")
                else str(row["alert_date"])
            ),
        }
        for row in rows
    ]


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
