"""Add encrypted insurance and home-vitals records for specialized adapters."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261223_0033"
down_revision = "20261222_0032"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "patient_vitals_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("device_type", sa.String(32), nullable=False),
        sa.Column("readings_enc", sa.Text(), nullable=False),
        sa.Column("source", sa.String(24), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "device_type IN ('glucometer', 'bp_monitor', 'pulse_oximeter')",
            name="ck_patient_vitals_device_type",
        ),
        sa.CheckConstraint(
            "source IN ('manual', 'synthetic_ocr')",
            name="ck_patient_vitals_source",
        ),
    )
    op.create_index(
        "ix_patient_vitals_subject_recorded",
        "patient_vitals_logs",
        ["subject_uid", "recorded_at"],
    )
    op.execute("ALTER TABLE public.patient_vitals_logs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.patient_vitals_logs FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY patient_vitals_subject_access
        ON public.patient_vitals_logs
        FOR ALL TO app_runtime
        USING (subject_uid = current_setting('app.user_id', true))
        WITH CHECK (subject_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY patient_vitals_retention
        ON public.patient_vitals_logs
        FOR ALL TO app_retention
        USING (created_at < now() - INTERVAL '24 months')
        WITH CHECK (created_at < now() - INTERVAL '24 months')
        """
    )
    op.execute(
        "GRANT SELECT, INSERT, DELETE ON public.patient_vitals_logs TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.patient_vitals_logs TO app_retention"
    )

    op.create_table(
        "insurance_precheck_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column(
            "order_id",
            sa.BigInteger(),
            sa.ForeignKey("online_orders.id", ondelete="SET NULL"),
        ),
        sa.Column("policy_provider", sa.String(32), nullable=False),
        sa.Column("policy_number_enc", sa.Text(), nullable=False),
        sa.Column("request_enc", sa.Text(), nullable=False),
        sa.Column("response_enc", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "policy_provider IN ('PMJAY', 'STAR_HEALTH', 'CORPORATE_OPD')",
            name="ck_insurance_precheck_provider",
        ),
    )
    op.create_index(
        "ix_insurance_precheck_subject_created",
        "insurance_precheck_logs",
        ["subject_uid", "created_at"],
    )
    op.execute("ALTER TABLE public.insurance_precheck_logs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.insurance_precheck_logs FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY insurance_precheck_subject_access
        ON public.insurance_precheck_logs
        FOR ALL TO app_runtime
        USING (subject_uid = current_setting('app.user_id', true))
        WITH CHECK (subject_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY insurance_precheck_retention
        ON public.insurance_precheck_logs
        FOR ALL TO app_retention
        USING (created_at < now() - INTERVAL '24 months')
        WITH CHECK (created_at < now() - INTERVAL '24 months')
        """
    )
    op.execute(
        "GRANT SELECT, INSERT, DELETE ON public.insurance_precheck_logs TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.insurance_precheck_logs TO app_retention"
    )

    op.add_column(
        "caregiver_links",
        sa.Column("check_in_requested_at", sa.DateTime(timezone=True)),
    )
    op.create_index(
        "ix_caregiver_links_checkin",
        "caregiver_links",
        ["caregiver_uid", "check_in_requested_at"],
    )
    op.execute(
        """
        CREATE POLICY medication_reminders_caregiver_read
        ON public.medication_reminders
        FOR SELECT TO app_runtime
        USING (
            EXISTS (
                SELECT 1
                FROM public.caregiver_links link
                WHERE link.patient_uid = medication_reminders.customer_uid
                  AND link.caregiver_uid = current_setting('app.user_id', true)
                  AND link.consent_status = 'ACTIVE'
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY medication_dose_logs_caregiver_read
        ON public.medication_dose_logs
        FOR SELECT TO app_runtime
        USING (
            EXISTS (
                SELECT 1
                FROM public.caregiver_links link
                WHERE link.patient_uid = medication_dose_logs.customer_uid
                  AND link.caregiver_uid = current_setting('app.user_id', true)
                  AND link.consent_status = 'ACTIVE'
            )
        )
        """
    )
    op.execute(
        "GRANT SELECT ON public.cdsco_recall_registry TO app_runtime"
    )


def downgrade() -> None:
    op.execute(
        "DROP POLICY IF EXISTS medication_dose_logs_caregiver_read "
        "ON public.medication_dose_logs"
    )
    op.execute(
        "DROP POLICY IF EXISTS medication_reminders_caregiver_read "
        "ON public.medication_reminders"
    )
    op.execute("REVOKE SELECT ON public.cdsco_recall_registry FROM app_runtime")
    op.drop_index("ix_caregiver_links_checkin", table_name="caregiver_links")
    op.drop_column("caregiver_links", "check_in_requested_at")

    op.execute(
        "DROP POLICY IF EXISTS insurance_precheck_retention "
        "ON public.insurance_precheck_logs"
    )
    op.execute(
        "DROP POLICY IF EXISTS insurance_precheck_subject_access "
        "ON public.insurance_precheck_logs"
    )
    op.execute(
        "REVOKE SELECT, INSERT, DELETE ON public.insurance_precheck_logs FROM app_runtime"
    )
    op.execute(
        "REVOKE SELECT, DELETE ON public.insurance_precheck_logs FROM app_retention"
    )
    op.drop_index(
        "ix_insurance_precheck_subject_created",
        table_name="insurance_precheck_logs",
    )
    op.drop_table("insurance_precheck_logs")

    op.execute(
        "DROP POLICY IF EXISTS patient_vitals_retention "
        "ON public.patient_vitals_logs"
    )
    op.execute(
        "DROP POLICY IF EXISTS patient_vitals_subject_access "
        "ON public.patient_vitals_logs"
    )
    op.execute(
        "REVOKE SELECT, INSERT, DELETE ON public.patient_vitals_logs FROM app_runtime"
    )
    op.execute(
        "REVOKE SELECT, DELETE ON public.patient_vitals_logs FROM app_retention"
    )
    op.drop_index(
        "ix_patient_vitals_subject_recorded",
        table_name="patient_vitals_logs",
    )
    op.drop_table("patient_vitals_logs")
