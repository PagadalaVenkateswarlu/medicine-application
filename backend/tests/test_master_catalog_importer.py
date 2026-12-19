from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.services.master_catalog import (
    catalog_identity_key,
    parse_master_catalog_csv,
)
from scripts.import_master_catalog import _row_parameters, import_rows


def _csv(*rows):
    normalized = []
    for row in rows:
        fields = [field.strip() for field in row.split(",")]
        if len(fields) == 7:
            canonical, generic, strength, hsn, gst, schedule, source = fields
            fields = [canonical, canonical, generic, strength, "tablet", hsn, gst, schedule, "AMBIENT", source]
        normalized.append(",".join(fields))
    return (
        "canonical_name,brand_name,generic_salt,strength,dosage_form,hsn_code,gst_slab,schedule_type,storage_type,source_name\n"
        + "\n".join(normalized)
    )


def test_catalog_importer_parses_active_and_quarantines_schedule_x_rows():
    rows = parse_master_catalog_csv(
        _csv(
            "Example tablet,Example Brand,Example salt,500 mg,tablet,300490,5,H,AMBIENT,Reviewed source",
            "Restricted tablet,Restricted Brand,Restricted salt,10 mg,tablet,300490,12,Schedule X,AMBIENT,Reviewed source",
        )
    )

    assert [row.schedule_type for row in rows] == ["H", "X"]
    assert rows[0].catalog_key == catalog_identity_key(
        "Example tablet",
        "Example salt",
        "500 mg",
    )
    quarantined = _row_parameters(rows[1])
    assert quarantined["schedule_type"] == "UNKNOWN"
    assert quarantined["is_active"] is False
    assert '"schedule_type": "X"' in quarantined["record_payload"]


def test_catalog_importer_rejects_bad_rates_and_conflicting_duplicates():
    with pytest.raises(ValueError, match="gst_slab"):
        parse_master_catalog_csv(
            _csv("Example tablet,Example salt,500 mg,300490,5.001,OTC,Reviewed source")
        )
    with pytest.raises(ValueError, match="conflicting records"):
        parse_master_catalog_csv(
            _csv(
                "Example tablet,Example salt,500 mg,300490,5,OTC,Reviewed source",
                "Example tablet,Example salt,500 mg,300490,12,OTC,Reviewed source",
            )
        )


def test_catalog_importer_refuses_runtime_database_role():
    class FakeConnection:
        def execute(self, *_args, **_kwargs):
            return SimpleNamespace(
                mappings=lambda: SimpleNamespace(
                    one=lambda: {
                        "role_name": "app_runtime",
                        "catalog_write": True,
                        "quarantine_write": True,
                    }
                )
            )

    class FakeEngine:
        @contextmanager
        def begin(self):
            yield FakeConnection()

        def dispose(self):
            pass

    row = parse_master_catalog_csv(
        _csv("Example tablet,Example salt,500 mg,300490,5,OTC,Reviewed source")
    )
    with patch("scripts.import_master_catalog.create_engine", return_value=FakeEngine()):
        with pytest.raises(RuntimeError, match="must not run as app_runtime"):
            import_rows("postgresql+psycopg://user:password@db/catalog", row)


def test_catalog_importer_uses_conflict_upserts_for_idempotence():
    statements = []

    class FakeResult:
        def mappings(self):
            return self

        def one(self):
            return {
                "role_name": "catalog_import",
                "catalog_write": True,
                "quarantine_write": True,
                "is_superuser": False,
                "catalog_owner": True,
                "quarantine_owner": True,
            }

    class FakeConnection:
        def execute(self, statement, params=None):
            statements.append((str(statement), params))
            return FakeResult()

    class FakeEngine:
        @contextmanager
        def begin(self):
            yield FakeConnection()

        def dispose(self):
            pass

    rows = parse_master_catalog_csv(
        _csv(
            "Example tablet,Example salt,500 mg,300490,5,OTC,Reviewed source",
            "Restricted tablet,Restricted salt,10 mg,300490,12,X,Reviewed source",
        )
    )
    with patch("scripts.import_master_catalog.create_engine", return_value=FakeEngine()):
        assert import_rows("postgresql+psycopg://user:password@db/catalog", rows) == (1, 1)

    upserts = [sql for sql, _ in statements if "ON CONFLICT (catalog_key)" in sql]
    assert len(upserts) == 3
    assert any("medicine_master_catalog_quarantine" in sql for sql in upserts)
