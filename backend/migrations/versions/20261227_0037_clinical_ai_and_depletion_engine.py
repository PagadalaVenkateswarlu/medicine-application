"""Add clinical AI, family health graph, care, and depletion schema."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "20261227_0037"
down_revision = "20261226_0036"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_shipments_status", "shipments", type_="check")
    op.create_check_constraint(
        "ck_shipments_status",
        "shipments",
        "status IN ('OUT_FOR_DELIVERY','DELIVERED','CANCELLED','COLD_CHAIN_BREACH')",
    )
    op.add_column("family_profiles", sa.Column("guardian_user_id", sa.String(128), nullable=True))
    op.add_column("family_profiles", sa.Column("encrypted_name", sa.Text(), nullable=True))
    op.add_column(
        "family_profiles",
        sa.Column("relationship", sa.String(16), nullable=False, server_default="self"),
    )
    op.add_column("family_profiles", sa.Column("age_years", sa.Integer(), nullable=True))
    op.add_column("family_profiles", sa.Column("biological_sex", sa.String(24), nullable=True))
    op.add_column("family_profiles", sa.Column("encrypted_allergies", sa.Text(), nullable=True))
    op.add_column(
        "family_profiles",
        sa.Column(
            "chronic_flags",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.execute(
        "UPDATE public.family_profiles "
        "SET guardian_user_id = subject_uid "
        "WHERE guardian_user_id IS NULL"
    )
    op.create_check_constraint(
        "ck_family_profiles_relationship",
        "family_profiles",
        "relationship IN ('self','parent','spouse','child','other')",
    )
    op.create_check_constraint(
        "ck_family_profiles_age",
        "family_profiles",
        "age_years IS NULL OR age_years BETWEEN 0 AND 130",
    )

    op.execute("DROP POLICY IF EXISTS family_profiles_subject ON public.family_profiles")
    op.execute(
        """
        CREATE POLICY family_profiles_guardian_access
        ON public.family_profiles
        FOR ALL TO app_runtime
        USING (
            guardian_user_id = current_setting('app.user_id', true)
            OR subject_uid = current_setting('app.user_id', true)
        )
        WITH CHECK (
            guardian_user_id = current_setting('app.user_id', true)
            OR (
                guardian_user_id IS NULL
                AND subject_uid = current_setting('app.user_id', true)
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY family_profiles_retention
        ON public.family_profiles
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    normalized_salts = sa.Column(
        "normalized_salts",
        postgresql.JSONB(),
        nullable=False,
        server_default=sa.text("'[]'::jsonb"),
    )
    op.add_column("medicine_cabinet_items", sa.Column("family_profile_id", sa.BigInteger(), nullable=True))
    op.create_foreign_key(
        "fk_medicine_cabinet_items_family_profile",
        "medicine_cabinet_items",
        "family_profiles",
        ["family_profile_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column("medicine_cabinet_items", normalized_salts)
    op.add_column("medicine_cabinet_items", sa.Column("daily_dosage_units", sa.Numeric(10, 3), nullable=True))
    op.add_column("medicine_cabinet_items", sa.Column("initial_units_count", sa.Integer(), nullable=True))
    op.add_column("medicine_cabinet_items", sa.Column("estimated_depletion_date", sa.Date(), nullable=True))
    op.add_column("medicine_cabinet_items", sa.Column("taper_schedule_json", postgresql.JSONB(), nullable=True))
    op.add_column(
        "medicine_cabinet_items",
        sa.Column("source_type", sa.String(24), nullable=False, server_default="manual"),
    )
    op.create_check_constraint(
        "ck_medicine_cabinet_source_type",
        "medicine_cabinet_items",
        "source_type IN ('manual','store_order','rx_ocr','discharge_summary','abdm_record')",
    )
    op.create_check_constraint(
        "ck_medicine_cabinet_daily_dosage",
        "medicine_cabinet_items",
        "daily_dosage_units IS NULL OR daily_dosage_units > 0",
    )
    op.create_check_constraint(
        "ck_medicine_cabinet_initial_units",
        "medicine_cabinet_items",
        "initial_units_count IS NULL OR initial_units_count >= 0",
    )
    op.create_index(
        "ix_medicine_cabinet_family_depletion",
        "medicine_cabinet_items",
        ["family_profile_id", "estimated_depletion_date"],
    )

    for table in (
        "patient_biomarkers",
        "patient_vitals_logs",
        "adherence_logs",
        "medication_dose_logs",
    ):
        op.add_column(
            table,
            sa.Column("family_profile_id", sa.BigInteger(), nullable=True),
        )
        op.create_foreign_key(
            f"fk_{table}_family_profile",
            table,
            "family_profiles",
            ["family_profile_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "adherence_checkin_events",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(128), nullable=False),
        sa.Column(
            "family_profile_id",
            sa.BigInteger(),
            sa.ForeignKey("family_profiles.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "cabinet_item_id",
            sa.BigInteger(),
            sa.ForeignKey("medicine_cabinet_items.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("skip_reason", sa.String(32), nullable=True),
        sa.Column("encrypted_notes", sa.Text(), nullable=True),
        sa.Column("triggered_action", sa.String(32), nullable=False, server_default="none"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "status IN ('taken','skipped','delayed')",
            name="ck_adherence_checkin_status",
        ),
        sa.CheckConstraint(
            "skip_reason IS NULL OR skip_reason IN "
            "('side_effect','too_expensive','out_of_stock','felt_better','forgot','other')",
            name="ck_adherence_checkin_skip_reason",
        ),
        sa.CheckConstraint(
            "triggered_action IN "
            "('jan_aushadhi_alternative','pvpi_draft_signal','pharmacist_escalation','refill_prompt','none')",
            name="ck_adherence_checkin_triggered_action",
        ),
    )
    op.create_index(
        "ix_adherence_checkin_user_scheduled",
        "adherence_checkin_events",
        ["user_id", "scheduled_at"],
    )
    op.execute("ALTER TABLE public.adherence_checkin_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.adherence_checkin_events FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY adherence_checkin_events_subject_access
        ON public.adherence_checkin_events
        FOR ALL TO app_runtime
        USING (user_id = current_setting('app.user_id', true))
        WITH CHECK (user_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY adherence_checkin_events_retention
        ON public.adherence_checkin_events
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    op.create_table(
        "care_pathways",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(128), nullable=False),
        sa.Column(
            "family_profile_id",
            sa.BigInteger(),
            sa.ForeignKey("family_profiles.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("pathway_type", sa.String(32), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("follow_up_date", sa.Date(), nullable=True),
        sa.Column("expected_daily_vitals", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("expected_symptoms", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("red_flag_thresholds", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "pathway_type IN ('post_cardiac_stent','post_surgery','dengue_recovery','gestational_diabetes','chronic_hypertension')",
            name="ck_care_pathways_type",
        ),
        sa.CheckConstraint("end_date >= start_date", name="ck_care_pathways_dates"),
    )
    op.create_index(
        "ix_care_pathways_user_start",
        "care_pathways",
        ["user_id", "start_date"],
    )
    op.execute("ALTER TABLE public.care_pathways ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.care_pathways FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY care_pathways_subject_access
        ON public.care_pathways
        FOR ALL TO app_runtime
        USING (user_id = current_setting('app.user_id', true))
        WITH CHECK (user_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY care_pathways_retention
        ON public.care_pathways
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    op.create_table(
        "pathway_daily_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(128), nullable=False),
        sa.Column(
            "pathway_id",
            sa.BigInteger(),
            sa.ForeignKey("care_pathways.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("log_date", sa.Date(), nullable=False),
        sa.Column("vitals", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("symptoms", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("anomaly_score", sa.Numeric(5, 2), nullable=True),
        sa.Column("escalated", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("pathway_id", "log_date", name="uq_pathway_daily_log_date"),
        sa.CheckConstraint(
            "anomaly_score IS NULL OR anomaly_score BETWEEN 0 AND 100",
            name="ck_pathway_daily_anomaly_score",
        ),
    )
    op.create_index(
        "ix_pathway_daily_logs_user_date",
        "pathway_daily_logs",
        ["user_id", "log_date"],
    )
    op.execute("ALTER TABLE public.pathway_daily_logs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.pathway_daily_logs FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY pathway_daily_logs_subject_access
        ON public.pathway_daily_logs
        FOR ALL TO app_runtime
        USING (user_id = current_setting('app.user_id', true))
        WITH CHECK (user_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY pathway_daily_logs_retention
        ON public.pathway_daily_logs
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    op.create_table(
        "clinical_knowledge_chunks",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("salt_name", sa.String(160), nullable=False),
        sa.Column("brand_examples", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("section_type", sa.String(32), nullable=False),
        sa.Column("content_text", sa.Text(), nullable=False),
        sa.Column("source_name", sa.String(32), nullable=False),
        sa.Column("source_url", sa.Text(), nullable=False),
        sa.Column("source_verification_date", sa.Date(), nullable=False),
        sa.Column("verified_by_role", sa.String(160), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "section_type IN ('indication','contraindication','renal_hepatic_dosing','side_effects','food_drug_interaction','lab_monitoring_rule','pregnancy_lactation')",
            name="ck_clinical_knowledge_section_type",
        ),
        sa.CheckConstraint(
            "source_name IN ('CDSCO','Indian_Pharmacopoeia','Manufacturer_PI')",
            name="ck_clinical_knowledge_source_name",
        ),
    )
    op.create_index(
        "ix_clinical_knowledge_salt_section",
        "clinical_knowledge_chunks",
        ["salt_name", "section_type"],
    )
    op.execute("ALTER TABLE public.clinical_knowledge_chunks ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.clinical_knowledge_chunks FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY clinical_knowledge_chunks_read
        ON public.clinical_knowledge_chunks
        FOR SELECT TO app_runtime
        USING (true)
        """
    )
    op.execute(
        """
        CREATE POLICY clinical_knowledge_chunks_retention
        ON public.clinical_knowledge_chunks
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    op.create_table(
        "regulated_feed_staging",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("feed_type", sa.String(24), nullable=False),
        sa.Column("source_name", sa.String(160), nullable=False),
        sa.Column("payload_json", postgresql.JSONB(), nullable=False),
        sa.Column("validation_status", sa.String(24), nullable=False),
        sa.Column("operator_status", sa.String(24), nullable=False, server_default="pending_review"),
        sa.Column("reviewed_by", sa.String(128), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "feed_type IN ('cdsco_recall','jan_aushadhi_mrp')",
            name="ck_regulated_feed_staging_type",
        ),
        sa.CheckConstraint(
            "validation_status IN ('valid','invalid')",
            name="ck_regulated_feed_staging_validation",
        ),
        sa.CheckConstraint(
            "operator_status IN ('pending_review','approved','rejected')",
            name="ck_regulated_feed_staging_operator",
        ),
    )
    op.create_index(
        "ix_regulated_feed_staging_review",
        "regulated_feed_staging",
        ["feed_type", "operator_status", "created_at"],
    )
    op.execute("ALTER TABLE public.regulated_feed_staging ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.regulated_feed_staging FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY regulated_feed_staging_platform_admin
        ON public.regulated_feed_staging
        FOR ALL TO app_runtime
        USING (COALESCE(current_setting('app.platform_admin_mfa', true), 'false') = 'true')
        WITH CHECK (COALESCE(current_setting('app.platform_admin_mfa', true), 'false') = 'true')
        """
    )

    op.create_table(
        "order_items",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "order_id",
            sa.BigInteger(),
            sa.ForeignKey("online_orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("customer_uid", sa.String(128), nullable=False),
        sa.Column("medicine_id", sa.BigInteger(), sa.ForeignKey("medicines.id", ondelete="SET NULL"), nullable=True),
        sa.Column("medicine_name", sa.String(160), nullable=False),
        sa.Column("strength", sa.String(80), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("normalized_salts", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("daily_dosage_units", sa.Numeric(10, 3), nullable=True),
        sa.Column("initial_units_count", sa.Integer(), nullable=True),
        sa.Column("estimated_depletion_date", sa.Date(), nullable=True),
        sa.Column("taper_schedule_json", postgresql.JSONB(), nullable=True),
        sa.Column("source_type", sa.String(24), nullable=False, server_default="manual"),
        sa.Column(
            "family_profile_id",
            sa.BigInteger(),
            sa.ForeignKey("family_profiles.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.CheckConstraint("quantity > 0", name="ck_order_items_quantity"),
        sa.CheckConstraint(
            "source_type IN ('manual','store_order','rx_ocr','discharge_summary','abdm_record')",
            name="ck_order_items_source_type",
        ),
    )
    op.create_index("ix_order_items_order", "order_items", ["order_id"])
    op.create_index("ix_order_items_customer", "order_items", ["customer_uid"])
    op.execute("ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY order_items_subject_access
        ON public.order_items
        FOR ALL TO app_runtime
        USING (customer_uid = current_setting('app.user_id', true))
        WITH CHECK (customer_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY order_items_retention
        ON public.order_items
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    for table in (
        "adherence_checkin_events",
        "care_pathways",
        "pathway_daily_logs",
        "order_items",
        "regulated_feed_staging",
    ):
        op.execute(
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON public.{table} TO app_runtime"
        )
        op.execute(
            f"GRANT SELECT, DELETE ON public.{table} TO app_retention"
        )
    op.execute(
        "GRANT SELECT ON public.clinical_knowledge_chunks TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.clinical_knowledge_chunks TO app_retention"
    )

    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE "
        "public.adherence_checkin_events_id_seq, "
        "public.care_pathways_id_seq, "
        "public.pathway_daily_logs_id_seq, "
        "public.clinical_knowledge_chunks_id_seq, "
        "public.order_items_id_seq, "
        "public.regulated_feed_staging_id_seq "
        "TO app_runtime"
    )

    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_profiles TO app_runtime")
    op.execute("GRANT SELECT, DELETE ON public.family_profiles TO app_retention")
    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE public.family_profiles_id_seq TO app_runtime"
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS regulated_feed_staging_platform_admin ON public.regulated_feed_staging")
    op.drop_table("regulated_feed_staging")
    op.drop_constraint("ck_shipments_status", "shipments", type_="check")
    op.create_check_constraint(
        "ck_shipments_status",
        "shipments",
        "status IN ('OUT_FOR_DELIVERY','DELIVERED','CANCELLED')",
    )
    op.execute("DROP POLICY IF EXISTS order_items_retention ON public.order_items")
    op.execute("DROP POLICY IF EXISTS order_items_subject_access ON public.order_items")
    op.drop_table("order_items")

    op.execute("DROP POLICY IF EXISTS clinical_knowledge_chunks_retention ON public.clinical_knowledge_chunks")
    op.execute("DROP POLICY IF EXISTS clinical_knowledge_chunks_read ON public.clinical_knowledge_chunks")
    op.drop_table("clinical_knowledge_chunks")

    op.execute("DROP POLICY IF EXISTS pathway_daily_logs_retention ON public.pathway_daily_logs")
    op.execute("DROP POLICY IF EXISTS pathway_daily_logs_subject_access ON public.pathway_daily_logs")
    op.drop_table("pathway_daily_logs")

    op.execute("DROP POLICY IF EXISTS care_pathways_retention ON public.care_pathways")
    op.execute("DROP POLICY IF EXISTS care_pathways_subject_access ON public.care_pathways")
    op.drop_table("care_pathways")

    op.execute("DROP POLICY IF EXISTS adherence_checkin_events_retention ON public.adherence_checkin_events")
    op.execute("DROP POLICY IF EXISTS adherence_checkin_events_subject_access ON public.adherence_checkin_events")
    op.drop_table("adherence_checkin_events")

    for table in (
        "patient_biomarkers",
        "patient_vitals_logs",
        "adherence_logs",
        "medication_dose_logs",
    ):
        op.drop_constraint(f"fk_{table}_family_profile", table, type_="foreignkey")
        op.drop_column(table, "family_profile_id")

    op.drop_index("ix_medicine_cabinet_family_depletion", table_name="medicine_cabinet_items")
    op.drop_constraint("ck_medicine_cabinet_initial_units", "medicine_cabinet_items", type_="check")
    op.drop_constraint("ck_medicine_cabinet_daily_dosage", "medicine_cabinet_items", type_="check")
    op.drop_constraint("ck_medicine_cabinet_source_type", "medicine_cabinet_items", type_="check")
    op.drop_constraint("fk_medicine_cabinet_items_family_profile", "medicine_cabinet_items", type_="foreignkey")
    op.drop_column("medicine_cabinet_items", "source_type")
    op.drop_column("medicine_cabinet_items", "taper_schedule_json")
    op.drop_column("medicine_cabinet_items", "estimated_depletion_date")
    op.drop_column("medicine_cabinet_items", "initial_units_count")
    op.drop_column("medicine_cabinet_items", "daily_dosage_units")
    op.drop_column("medicine_cabinet_items", "normalized_salts")
    op.drop_column("medicine_cabinet_items", "family_profile_id")

    op.execute("DROP POLICY IF EXISTS family_profiles_retention ON public.family_profiles")
    op.execute("DROP POLICY IF EXISTS family_profiles_guardian_access ON public.family_profiles")
    op.drop_constraint("ck_family_profiles_age", "family_profiles", type_="check")
    op.drop_constraint("ck_family_profiles_relationship", "family_profiles", type_="check")
    op.drop_column("family_profiles", "chronic_flags")
    op.drop_column("family_profiles", "encrypted_allergies")
    op.drop_column("family_profiles", "biological_sex")
    op.drop_column("family_profiles", "age_years")
    op.drop_column("family_profiles", "relationship")
    op.drop_column("family_profiles", "encrypted_name")
    op.drop_column("family_profiles", "guardian_user_id")
