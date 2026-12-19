from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory


def test_migration_graph_has_single_head():
    config = Config("backend/alembic.ini")
    config.set_main_option("script_location", "backend/migrations")
    script = ScriptDirectory.from_config(config)

    assert script.get_heads() == ["20270102_0044"]


def test_pos_catalog_migration_scopes_runtime_access_and_quarantines_x():
    migration_path = (
        Path(__file__).parents[1]
        / "migrations"
        / "versions"
        / "20270102_0044_store_pos_master_catalog.py"
    )
    migration = migration_path.read_text(encoding="utf-8")

    assert "ALTER TABLE public.medicine_master_catalog ENABLE ROW LEVEL SECURITY" in migration
    assert "FOR SELECT TO app_runtime" in migration
    assert "GRANT SELECT ON public.medicine_master_catalog TO app_runtime" in migration
    assert "REVOKE ALL ON public.medicine_master_catalog_quarantine" in migration
    normalized_migration = " ".join(migration.split())
    assert (
        "ALTER TABLE public.medicine_master_catalog_quarantine ENABLE ROW LEVEL SECURITY"
        in normalized_migration
    )
    assert "GRANT SELECT, INSERT ON public.sales TO app_runtime" in migration
    assert "GRANT SELECT, INSERT ON public.purchases TO app_runtime" in migration
    assert "GRANT USAGE, SELECT ON SEQUENCE public.sales_id_seq" in migration
    assert "fk_sales_batch_same_store" in migration
    assert "ck_sales_controlled_prescriber_details" in migration
