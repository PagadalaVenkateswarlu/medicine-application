"""Add minimized clinical signals, LASA rules, and regional search aggregates."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261222_0032"
down_revision = "20261221_0031"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "clinical_escalation_queue",
        sa.Column("signal_kind", sa.String(32)),
    )
    op.add_column(
        "clinical_escalation_queue",
        sa.Column("salt_key", sa.String(160)),
    )
    op.add_column(
        "clinical_escalation_queue",
        sa.Column("batch_number", sa.String(100)),
    )
    op.create_index(
        "ix_clinical_escalation_signal_created",
        "clinical_escalation_queue",
        ["signal_kind", "created_at"],
    )
    op.execute("ALTER TABLE public.clinical_escalation_queue ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.clinical_escalation_queue FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY clinical_escalation_user_insert
        ON public.clinical_escalation_queue
        FOR INSERT TO app_runtime
        WITH CHECK (
            phone_hash = current_setting('app.escalation_phone_hash', true)
            AND priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')
        )
        """
    )
    op.execute(
        """
        CREATE POLICY clinical_escalation_admin_read
        ON public.clinical_escalation_queue
        FOR SELECT TO app_runtime
        USING (current_setting('app.platform_admin', true) = 'true')
        """
    )
    op.execute(
        """
        CREATE POLICY clinical_escalation_retention
        ON public.clinical_escalation_queue
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute(
        "REVOKE UPDATE, DELETE ON public.clinical_escalation_queue FROM app_runtime"
    )
    op.execute(
        "GRANT SELECT, INSERT ON public.clinical_escalation_queue TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.clinical_escalation_queue TO app_retention"
    )
    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE public.clinical_escalation_queue_id_seq TO app_runtime"
    )

    op.execute("ALTER TABLE public.adherence_logs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.adherence_logs FORCE ROW LEVEL SECURITY")
    op.create_index(
        "ix_adherence_logs_phone_logged",
        "adherence_logs",
        ["phone_hash", "logged_at"],
    )
    op.execute(
        """
        CREATE POLICY adherence_logs_user_access
        ON public.adherence_logs
        FOR SELECT TO app_runtime
        USING (
            phone_hash = current_setting('app.adherence_phone_hash', true)
            OR phone_hash = current_setting('app.adherence_legacy_hash', true)
        )
        """
    )
    op.execute(
        """
        CREATE POLICY adherence_logs_user_insert
        ON public.adherence_logs
        FOR INSERT TO app_runtime
        WITH CHECK (
            phone_hash = current_setting('app.adherence_phone_hash', true)
        )
        """
    )
    op.execute(
        """
        CREATE POLICY adherence_logs_retention
        ON public.adherence_logs
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute("REVOKE UPDATE, DELETE ON public.adherence_logs FROM app_runtime")
    op.execute("GRANT SELECT, INSERT ON public.adherence_logs TO app_runtime")
    op.execute("GRANT SELECT, DELETE ON public.adherence_logs TO app_retention")
    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE public.adherence_logs_id_seq TO app_runtime"
    )

    op.create_table(
        "lasa_drug_pairs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("brand_a", sa.String(120), nullable=False),
        sa.Column("brand_b", sa.String(120), nullable=False),
        sa.Column("check_instruction", sa.String(500), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.UniqueConstraint("brand_a", "brand_b", name="uq_lasa_drug_pair"),
        sa.CheckConstraint("brand_a <> brand_b", name="ck_lasa_distinct_brands"),
    )
    op.execute("ALTER TABLE public.lasa_drug_pairs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.lasa_drug_pairs FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY lasa_drug_pairs_read
        ON public.lasa_drug_pairs
        FOR SELECT TO app_runtime, app_retention
        USING (true)
        """
    )
    op.execute("GRANT SELECT ON public.lasa_drug_pairs TO app_runtime, app_retention")
    op.execute(
        """
        INSERT INTO public.lasa_drug_pairs (brand_a, brand_b, check_instruction)
        VALUES
            ('Azithral', 'Azoran', 'Double-check the exact brand, active salt, and strength against the original prescription.'),
            ('Taxim', 'Taxim-O', 'Double-check the exact brand, formulation, active salt, and strength against the original prescription.'),
            ('Dolo', 'Dolonex', 'Double-check the exact brand, active salt, and strength against the original prescription.'),
            ('Neurobion', 'Neurontin', 'Double-check the exact brand, active salt, and strength against the original prescription.')
        ON CONFLICT (brand_a, brand_b) DO NOTHING
        """
    )

    op.create_table(
        "pharmacovigilance_signals",
        sa.Column("signal_key", sa.String(64), primary_key=True),
        sa.Column("report_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.execute("ALTER TABLE public.pharmacovigilance_signals ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.pharmacovigilance_signals FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY pharmacovigilance_admin_access
        ON public.pharmacovigilance_signals
        FOR SELECT TO app_runtime
        USING (current_setting('app.platform_admin', true) = 'true')
        """
    )
    op.execute(
        """
        CREATE POLICY pharmacovigilance_admin_insert
        ON public.pharmacovigilance_signals
        FOR INSERT TO app_runtime
        WITH CHECK (current_setting('app.platform_admin', true) = 'true')
        """
    )
    op.execute(
        """
        CREATE POLICY pharmacovigilance_retention
        ON public.pharmacovigilance_signals
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute(
        "GRANT SELECT, INSERT ON public.pharmacovigilance_signals TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.pharmacovigilance_signals TO app_retention"
    )

    op.create_table(
        "regional_search_topic_daily",
        sa.Column("region_key", sa.String(120), primary_key=True),
        sa.Column("topic", sa.String(32), primary_key=True),
        sa.Column("search_date", sa.Date(), primary_key=True),
        sa.Column("search_count", sa.Integer(), nullable=False, server_default="0"),
        sa.CheckConstraint(
            "topic IN ('fever', 'respiratory', 'gastrointestinal')",
            name="ck_regional_search_topic",
        ),
        sa.CheckConstraint("search_count >= 0", name="ck_regional_search_count"),
        sa.CheckConstraint("length(region_key) BETWEEN 2 AND 120", name="ck_regional_search_region"),
    )
    op.execute("ALTER TABLE public.regional_search_topic_daily ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.regional_search_topic_daily FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY regional_search_owner_read
        ON public.regional_search_topic_daily
        FOR SELECT TO app_runtime
        USING (
            current_setting('app.search_aggregate_write', true) = 'true'
            OR EXISTS (
                SELECT 1
                FROM public.stores store_row
                WHERE store_row.id = current_setting('app.user_id', true)
                  AND lower(regexp_replace(trim(store_row.region), '\\s+', ' ', 'g')) =
                      regional_search_topic_daily.region_key
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY regional_search_aggregate_insert
        ON public.regional_search_topic_daily
        FOR INSERT TO app_runtime
        WITH CHECK (
            topic IN ('fever', 'respiratory', 'gastrointestinal')
            AND length(region_key) BETWEEN 2 AND 120
            AND search_count = 1
        )
        """
    )
    op.execute(
        """
        CREATE POLICY regional_search_aggregate_update
        ON public.regional_search_topic_daily
        FOR UPDATE TO app_runtime
        USING (topic IN ('fever', 'respiratory', 'gastrointestinal'))
        WITH CHECK (
            topic IN ('fever', 'respiratory', 'gastrointestinal')
            AND search_count >= 1
        )
        """
    )
    op.execute(
        """
        CREATE POLICY regional_search_retention
        ON public.regional_search_topic_daily
        FOR ALL TO app_retention
        USING (search_date < CURRENT_DATE - 90)
        WITH CHECK (search_date < CURRENT_DATE - 90)
        """
    )
    op.execute(
        "GRANT SELECT, INSERT ON public.regional_search_topic_daily TO app_runtime"
    )
    op.execute(
        "GRANT UPDATE (search_count) ON public.regional_search_topic_daily TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.regional_search_topic_daily TO app_retention"
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS regional_search_retention ON public.regional_search_topic_daily")
    op.execute("DROP POLICY IF EXISTS regional_search_aggregate_update ON public.regional_search_topic_daily")
    op.execute("DROP POLICY IF EXISTS regional_search_aggregate_insert ON public.regional_search_topic_daily")
    op.execute("DROP POLICY IF EXISTS regional_search_owner_read ON public.regional_search_topic_daily")
    op.drop_table("regional_search_topic_daily")

    op.execute("DROP POLICY IF EXISTS pharmacovigilance_retention ON public.pharmacovigilance_signals")
    op.execute("DROP POLICY IF EXISTS pharmacovigilance_admin_insert ON public.pharmacovigilance_signals")
    op.execute("DROP POLICY IF EXISTS pharmacovigilance_admin_access ON public.pharmacovigilance_signals")
    op.drop_table("pharmacovigilance_signals")

    op.execute("DROP POLICY IF EXISTS lasa_drug_pairs_read ON public.lasa_drug_pairs")
    op.drop_table("lasa_drug_pairs")

    op.execute("DROP POLICY IF EXISTS adherence_logs_retention ON public.adherence_logs")
    op.execute("DROP POLICY IF EXISTS adherence_logs_user_insert ON public.adherence_logs")
    op.execute("DROP POLICY IF EXISTS adherence_logs_user_access ON public.adherence_logs")
    op.drop_index("ix_adherence_logs_phone_logged", table_name="adherence_logs")
    op.execute("GRANT SELECT, INSERT ON public.adherence_logs TO app_runtime")
    op.execute("REVOKE SELECT, DELETE ON public.adherence_logs FROM app_retention")
    op.execute("ALTER TABLE public.adherence_logs NO FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.adherence_logs DISABLE ROW LEVEL SECURITY")

    op.execute("DROP POLICY IF EXISTS clinical_escalation_retention ON public.clinical_escalation_queue")
    op.execute("DROP POLICY IF EXISTS clinical_escalation_admin_read ON public.clinical_escalation_queue")
    op.execute("DROP POLICY IF EXISTS clinical_escalation_user_insert ON public.clinical_escalation_queue")
    op.execute("GRANT SELECT, INSERT, UPDATE ON public.clinical_escalation_queue TO app_runtime")
    op.execute("REVOKE SELECT, DELETE ON public.clinical_escalation_queue FROM app_retention")
    op.execute("ALTER TABLE public.clinical_escalation_queue NO FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.clinical_escalation_queue DISABLE ROW LEVEL SECURITY")
    op.drop_index("ix_clinical_escalation_signal_created", table_name="clinical_escalation_queue")
    op.drop_column("clinical_escalation_queue", "batch_number")
    op.drop_column("clinical_escalation_queue", "salt_key")
    op.drop_column("clinical_escalation_queue", "signal_kind")
