"""Add CDSCO recall, clinical safety, caregiver logs, and payment fields."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261212_0026"
down_revision = "20261207_0025"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cdsco_recall_registry",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("batch_number", sa.String(100), nullable=False),
        sa.Column("drug_name", sa.String(255), nullable=False),
        sa.Column("manufacturer", sa.String(255), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("alert_date", sa.Date(), nullable=False),
        sa.Column("synced_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.UniqueConstraint("batch_number", "drug_name", name="uq_cdsco_batch_drug"),
    )
    op.create_index("idx_cdsco_batch_number", "cdsco_recall_registry", ["batch_number"])

    op.create_table(
        "clinical_interaction_graph",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("salt_a", sa.String(255), nullable=False),
        sa.Column("salt_b", sa.String(255), nullable=False),
        sa.Column("interaction_category", sa.String(50), nullable=False),
        sa.Column("severity", sa.String(30), nullable=False),
        sa.Column("clinical_guidance", sa.Text(), nullable=False),
        sa.Column("source_reference", sa.String(255)),
        sa.UniqueConstraint("salt_a", "salt_b", name="uq_clinical_salt_pair"),
    )
    op.create_index("idx_interaction_salt_a", "clinical_interaction_graph", ["salt_a"])
    op.create_index("idx_interaction_salt_b", "clinical_interaction_graph", ["salt_b"])

    op.create_table(
        "renal_dosing_rules",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("salt_name", sa.String(255), nullable=False),
        sa.Column("egfr_cutoff", sa.Numeric(5, 2), nullable=False),
        sa.Column("adjustment_note", sa.Text(), nullable=False),
        sa.UniqueConstraint("salt_name", "egfr_cutoff", name="uq_renal_salt_cutoff"),
    )

    op.create_table(
        "caregiver_links",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), primary_key=True),
        sa.Column("caregiver_uid", sa.String(128), nullable=False),
        sa.Column("patient_uid", sa.String(128), nullable=False),
        sa.Column("relationship_label", sa.String(64), nullable=False),
        sa.Column("consent_status", sa.String(30), server_default="ACTIVE", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.UniqueConstraint("caregiver_uid", "patient_uid", name="uq_caregiver_patient"),
    )
    op.create_index("idx_caregiver_uid", "caregiver_links", ["caregiver_uid"])
    op.execute("ALTER TABLE caregiver_links ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE caregiver_links FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY caregiver_links_tenant_isolation ON caregiver_links
        FOR ALL TO app_runtime
        USING (
            caregiver_uid = current_setting('app.user_id', true)
            OR patient_uid = current_setting('app.user_id', true)
        )
        WITH CHECK (
            caregiver_uid = current_setting('app.user_id', true)
            OR patient_uid = current_setting('app.user_id', true)
        )
        """
    )

    op.create_table(
        "adherence_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("schedule_id", sa.String(128), nullable=False),
        sa.Column("phone_hash", sa.String(64), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("logged_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_table(
        "caregiver_alerts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("phone_hash", sa.String(64), nullable=False),
        sa.Column("alert_type", sa.String(50), nullable=False),
        sa.Column("reference_id", sa.String(128), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_table(
        "clinical_escalation_queue",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("phone_hash", sa.String(64), nullable=False),
        sa.Column("trigger_source", sa.String(64), nullable=False),
        sa.Column("priority", sa.String(20), nullable=False),
        sa.Column("status", sa.String(30), server_default="OPEN", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )

    op.add_column("online_orders", sa.Column("customer_name_enc", sa.Text()))
    op.add_column("online_orders", sa.Column("customer_phone_enc", sa.Text()))
    op.add_column("online_orders", sa.Column("delivery_address_enc", sa.Text()))
    op.add_column("online_orders", sa.Column("payment_status", sa.String(30), server_default="UNPAID", nullable=False))
    op.add_column("online_orders", sa.Column("razorpay_order_id", sa.String(100)))
    op.add_column("online_orders", sa.Column("razorpay_payment_id", sa.String(100)))
    op.add_column("online_orders", sa.Column("clinical_guardrail_status", sa.String(40), server_default="PENDING_CHECK", nullable=False))
    op.add_column("online_orders", sa.Column("pharmacist_verified_by", sa.String(128)))
    op.add_column("medicine_cabinet_items", sa.Column("safety_status", sa.String(30), server_default="CLEAR", nullable=False))
    op.add_column("medicine_cabinet_items", sa.Column("safety_alert_note", sa.Text()))


def downgrade() -> None:
    op.drop_column("medicine_cabinet_items", "safety_alert_note")
    op.drop_column("medicine_cabinet_items", "safety_status")
    op.drop_column("online_orders", "pharmacist_verified_by")
    op.drop_column("online_orders", "clinical_guardrail_status")
    op.drop_column("online_orders", "razorpay_payment_id")
    op.drop_column("online_orders", "razorpay_order_id")
    op.drop_column("online_orders", "payment_status")
    op.drop_column("online_orders", "delivery_address_enc")
    op.drop_column("online_orders", "customer_phone_enc")
    op.drop_column("online_orders", "customer_name_enc")
    op.drop_table("clinical_escalation_queue")
    op.drop_table("caregiver_alerts")
    op.drop_table("adherence_logs")
    op.execute("DROP POLICY IF EXISTS caregiver_links_tenant_isolation ON caregiver_links")
    op.drop_index("idx_caregiver_uid", table_name="caregiver_links")
    op.drop_table("caregiver_links")
    op.drop_table("renal_dosing_rules")
    op.drop_index("idx_interaction_salt_b", table_name="clinical_interaction_graph")
    op.drop_index("idx_interaction_salt_a", table_name="clinical_interaction_graph")
    op.drop_table("clinical_interaction_graph")
    op.drop_index("idx_cdsco_batch_number", table_name="cdsco_recall_registry")
    op.drop_table("cdsco_recall_registry")
