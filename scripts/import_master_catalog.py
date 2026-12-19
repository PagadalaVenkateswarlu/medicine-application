#!/usr/bin/env python3
"""Import a reviewed CSV master catalogue; Schedule X rows are quarantined."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text


ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.services.master_catalog import MasterCatalogRow, parse_master_catalog_csv  # noqa: E402


_UPSERT_ACTIVE = text(
    """
    INSERT INTO public.medicine_master_catalog (
        catalog_key, canonical_name, brand_name, generic_salt, strength,
        dosage_form, hsn_code, gst_slab, schedule_type, storage_type,
        source_name, is_active, updated_at
    )
    VALUES (
        :catalog_key, :canonical_name, :brand_name, :generic_salt, :strength,
        :dosage_form, :hsn_code, :gst_slab, :schedule_type, :storage_type,
        :source_name, :is_active, now()
    )
    ON CONFLICT (catalog_key) DO UPDATE SET
        canonical_name = EXCLUDED.canonical_name,
        brand_name = EXCLUDED.brand_name,
        generic_salt = EXCLUDED.generic_salt,
        strength = EXCLUDED.strength,
        dosage_form = EXCLUDED.dosage_form,
        hsn_code = EXCLUDED.hsn_code,
        gst_slab = EXCLUDED.gst_slab,
        schedule_type = EXCLUDED.schedule_type,
        storage_type = EXCLUDED.storage_type,
        source_name = EXCLUDED.source_name,
        is_active = EXCLUDED.is_active,
        updated_at = now()
    """
)
_UPSERT_QUARANTINE = text(
    """
    INSERT INTO public.medicine_master_catalog_quarantine (
        catalog_key, schedule_type, source_name, record_payload, quarantined_at
    )
    VALUES (
        :catalog_key, 'X', :source_name, CAST(:record_payload AS jsonb), now()
    )
    ON CONFLICT (catalog_key) DO UPDATE SET
        source_name = EXCLUDED.source_name,
        record_payload = EXCLUDED.record_payload,
        quarantined_at = now()
    """
)


def _row_parameters(row: MasterCatalogRow) -> dict[str, object]:
    is_schedule_x = row.schedule_type == "X"
    is_active_schedule = row.schedule_type in {"OTC", "H", "H1"}
    payload = row.payload()
    if is_schedule_x:
        payload["schedule_type"] = "X"
    return {
        **payload,
        "catalog_key": row.catalog_key,
        "gst_slab": row.gst_slab,
        "schedule_type": "UNKNOWN" if is_schedule_x else row.schedule_type,
        "is_active": is_active_schedule,
        "record_payload": json.dumps(payload, ensure_ascii=True),
    }


def _assert_import_connection(connection) -> None:
    result = connection.execute(
        text(
            """
            SELECT current_user AS role_name,
                   role.rolsuper AS is_superuser,
                   has_table_privilege(
                       current_user,
                       'public.medicine_master_catalog',
                       'INSERT,UPDATE'
                   ) AS catalog_write,
                   has_table_privilege(
                       current_user,
                       'public.medicine_master_catalog_quarantine',
                       'INSERT,UPDATE,DELETE'
                   ) AS quarantine_write,
                   (
                       SELECT relation.relowner = role.oid
                       FROM pg_class AS relation
                       WHERE relation.oid = 'public.medicine_master_catalog'::regclass
                   ) AS catalog_owner,
                   (
                       SELECT relation.relowner = role.oid
                       FROM pg_class AS relation
                       WHERE relation.oid = 'public.medicine_master_catalog_quarantine'::regclass
                   ) AS quarantine_owner
            FROM pg_roles AS role
            WHERE role.rolname = current_user
            """
        )
    ).mappings().one()
    if result["role_name"] == "app_runtime":
        raise RuntimeError("The catalogue importer must not run as app_runtime.")
    if not result["catalog_write"] or not result["quarantine_write"]:
        raise RuntimeError(
            "The configured import role must have write access to the master "
            "catalogue and its restricted quarantine table."
        )
    if not result["is_superuser"] and not (
        result["catalog_owner"] and result["quarantine_owner"]
    ):
        raise RuntimeError(
            "The catalogue import role must own both catalogue tables or be a database superuser."
        )


def import_rows(database_url: str, rows: tuple[MasterCatalogRow, ...]) -> tuple[int, int]:
    if not database_url.startswith("postgresql+psycopg://"):
        raise ValueError("CATALOG_IMPORT_DATABASE_URL must use postgresql+psycopg://.")
    engine = create_engine(database_url, pool_pre_ping=True)
    imported = 0
    quarantined = 0
    try:
        with engine.begin() as connection:
            _assert_import_connection(connection)
            for row in rows:
                params = _row_parameters(row)
                connection.execute(_UPSERT_ACTIVE, params)
                if row.schedule_type == "X":
                    connection.execute(_UPSERT_QUARANTINE, params)
                    quarantined += 1
                else:
                    connection.execute(
                        text(
                            """
                            DELETE FROM public.medicine_master_catalog_quarantine
                            WHERE catalog_key = :catalog_key
                            """
                        ),
                        {"catalog_key": row.catalog_key},
                    )
                    if row.schedule_type in {"OTC", "H", "H1"}:
                        imported += 1
    finally:
        engine.dispose()
    return imported, quarantined


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_file", type=Path, help="Reviewed CSV with catalogue fields")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate the input and report counts without connecting to PostgreSQL",
    )
    args = parser.parse_args()
    try:
        contents = args.csv_file.read_text(encoding="utf-8-sig")
        rows = parse_master_catalog_csv(contents)
        active_count = sum(row.schedule_type in {"OTC", "H", "H1"} for row in rows)
        quarantined_count = sum(row.schedule_type == "X" for row in rows)
        inactive_count = len(rows) - active_count - quarantined_count
        if args.dry_run:
            print(
                f"Validated {len(rows)} unique rows: "
                f"{active_count} active, {inactive_count} inactive/unclassified, "
                f"{quarantined_count} Schedule X quarantined."
            )
            return 0
        database_url = os.environ.get("CATALOG_IMPORT_DATABASE_URL", "")
        if not database_url:
            raise RuntimeError(
                "Set CATALOG_IMPORT_DATABASE_URL to a privileged migration/import "
                "connection; never use the app_runtime credential."
            )
        imported, quarantined = import_rows(database_url, rows)
        print(
            f"Imported {imported} active rows and quarantined "
            f"{quarantined} Schedule X rows."
        )
        return 0
    except (OSError, ValueError, RuntimeError) as error:
        parser.error(str(error))
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
