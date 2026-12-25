from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory


def test_migration_graph_has_single_head():
    config = Config("backend/alembic.ini")
    config.set_main_option("script_location", "backend/migrations")
    script = ScriptDirectory.from_config(config)

    assert script.get_heads() == ["20270103_0045"]


VERSIONS_DIR = Path(__file__).parents[1] / "migrations" / "versions"


def test_migration_filenames_match_revisions_and_are_unique():
    revisions = {}
    for path in sorted(VERSIONS_DIR.glob("*.py")):
        if path.name.startswith("__"):
            continue
        source = path.read_text(encoding="utf-8")
        revision = None
        for line in source.splitlines():
            if line.startswith("revision = "):
                revision = line.split("=", 1)[1].strip().strip('"\'')
                break
        assert revision, f"{path.name}: revision is missing"
        assert path.name.startswith(f"{revision}_"), (
            f"{path.name}: filename prefix must match revision '{revision}'"
        )
        assert revision not in revisions, (
            f"Duplicate migration revision '{revision}' in {path.name} and {revisions[revision]}"
        )
        revisions[revision] = path.name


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


def test_lasa_seed_runs_before_forced_read_only_rls():
    migration_path = VERSIONS_DIR / "20261222_0032_advanced_ai_adapters.py"
    migration = migration_path.read_text(encoding="utf-8")

    seed_position = migration.index("INSERT INTO public.lasa_drug_pairs")
    enable_position = migration.index(
        "ALTER TABLE public.lasa_drug_pairs ENABLE ROW LEVEL SECURITY"
    )
    force_position = migration.index(
        "ALTER TABLE public.lasa_drug_pairs FORCE ROW LEVEL SECURITY"
    )
    read_policy_position = migration.index("CREATE POLICY lasa_drug_pairs_read")
    grant_position = migration.index(
        "GRANT SELECT ON public.lasa_drug_pairs",
        read_policy_position,
    )

    assert seed_position < enable_position < force_position < read_policy_position
    assert "FOR SELECT TO app_runtime, app_retention" in migration
    assert "FOR INSERT" not in migration[read_policy_position:grant_position]


def test_specialized_ai_migration_reuses_existing_caregiver_read_policies():
    caregiver_migration = (
        VERSIONS_DIR / "20261219_0029_caregiver_cabinet_read.py"
    ).read_text(encoding="utf-8")
    specialized_migration = (
        VERSIONS_DIR / "20261223_0033_specialized_ai_modules.py"
    ).read_text(encoding="utf-8")

    for policy in (
        "medication_reminders_caregiver_read",
        "medication_dose_logs_caregiver_read",
    ):
        assert f"CREATE POLICY {policy}" in caregiver_migration
        assert f"CREATE POLICY {policy}" not in specialized_migration
        assert f"DROP POLICY IF EXISTS {policy}" not in specialized_migration

    assert "customer_uid = current_setting('app.actor_id', true)" in caregiver_migration
    assert "link.consent_status = 'ACTIVE'" in caregiver_migration


def test_community_feedback_triage_check_uses_existing_column():
    migration = (
        VERSIONS_DIR / "20261230_0040_community_feedback.py"
    ).read_text(encoding="utf-8")

    assert (
        "triage_status TEXT NOT NULL DEFAULT 'new'"
        "\n                CHECK (triage_status IN"
    ) in migration
    assert "CHECK (status IN" not in migration
