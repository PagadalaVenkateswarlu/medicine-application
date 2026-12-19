"""Add batch-linked POS tax snapshots and a restricted master catalogue."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql


revision = "20270102_0044"
down_revision = "20270101_0043"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "medicine_master_catalog",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("catalog_key", sa.String(length=512), nullable=False),
        sa.Column("canonical_name", sa.String(length=160), nullable=False),
        sa.Column("generic_salt", sa.String(length=240), nullable=False),
        sa.Column("strength", sa.String(length=80), nullable=False),
        sa.Column("hsn_code", sa.String(length=8), nullable=False),
        sa.Column("gst_slab", sa.Numeric(5, 2), nullable=False),
        sa.Column("schedule_type", sa.String(length=12), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "gst_slab IN (0, 5, 12, 18)",
            name="ck_medicine_master_catalog_gst_slab",
        ),
        sa.CheckConstraint(
            "schedule_type IN ('OTC','H','H1','OTHER','UNKNOWN')",
            name="ck_medicine_master_catalog_schedule_type",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("catalog_key", name="uq_medicine_master_catalog_key"),
        schema="public",
    )
    op.create_index(
        "ix_medicine_master_catalog_salt_strength",
        "medicine_master_catalog",
        ["generic_salt", "strength"],
        schema="public",
    )
    op.execute(
        "ALTER TABLE public.medicine_master_catalog ENABLE ROW LEVEL SECURITY"
    )
    op.execute(
        """
        CREATE POLICY medicine_master_catalog_runtime_read
        ON public.medicine_master_catalog
        FOR SELECT TO app_runtime
        USING (true)
        """
    )
    op.execute("REVOKE ALL ON public.medicine_master_catalog FROM PUBLIC")
    op.execute(
        "GRANT SELECT ON public.medicine_master_catalog TO app_runtime"
    )
    op.execute(
        "REVOKE ALL ON SEQUENCE public.medicine_master_catalog_id_seq "
        "FROM PUBLIC, app_runtime"
    )

    op.create_table(
        "medicine_master_catalog_quarantine",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("catalog_key", sa.String(length=512), nullable=False),
        sa.Column("schedule_type", sa.String(length=12), nullable=False),
        sa.Column("source_name", sa.String(length=120), nullable=False),
        sa.Column(
            "record_payload",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
        ),
        sa.Column(
            "quarantined_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "schedule_type = 'X'",
            name="ck_medicine_master_catalog_quarantine_schedule_x",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "catalog_key",
            name="uq_medicine_master_catalog_quarantine_key",
        ),
        schema="public",
    )
    op.execute(
        "REVOKE ALL ON public.medicine_master_catalog_quarantine "
        "FROM PUBLIC, app_runtime"
    )
    op.execute(
        "ALTER TABLE public.medicine_master_catalog_quarantine ENABLE ROW LEVEL SECURITY"
    )
    op.execute(
        "REVOKE ALL ON SEQUENCE public.medicine_master_catalog_quarantine_id_seq "
        "FROM PUBLIC, app_runtime"
    )

    op.create_unique_constraint(
        "uq_medicine_batches_store_id",
        "medicine_batches",
        ["store_id", "id"],
    )
    op.add_column(
        "sales",
        sa.Column("batch_id", sa.Integer(), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("quantity_unit", sa.String(length=12), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("batch_number_snapshot", sa.String(length=80), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("batch_expiry_snapshot", sa.Date(), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("schedule_type", sa.String(length=12), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("prescriber_name", sa.String(length=160), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column(
            "prescriber_registration_number",
            sa.String(length=80),
            nullable=True,
        ),
    )
    op.add_column(
        "sales",
        sa.Column("taxable_amount", sa.Numeric(14, 2), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("cgst_amount", sa.Numeric(14, 2), nullable=True),
    )
    op.add_column(
        "sales",
        sa.Column("sgst_amount", sa.Numeric(14, 2), nullable=True),
    )
    op.alter_column(
        "sales",
        "unit_price",
        existing_type=sa.Numeric(12, 2),
        type_=sa.Numeric(12, 6),
        existing_nullable=False,
    )
    op.drop_constraint("ck_sales_gst_slab_supported", "sales", type_="check")
    op.create_check_constraint(
        "ck_sales_gst_slab_supported",
        "sales",
        "gst_slab IS NULL OR gst_slab IN (0, 5, 12, 18)",
    )
    op.create_check_constraint(
        "ck_sales_schedule_type",
        "sales",
        "schedule_type IS NULL OR schedule_type IN ('OTC','H','H1','OTHER','UNKNOWN')",
    )
    op.create_check_constraint(
        "ck_sales_controlled_prescriber_details",
        "sales",
        "schedule_type IS NULL OR schedule_type NOT IN ('H','H1') OR "
        "(length(trim(coalesce(prescriber_name, ''))) > 0 AND "
        "length(trim(coalesce(prescriber_registration_number, ''))) > 0)",
    )
    op.create_check_constraint(
        "ck_sales_quantity_unit",
        "sales",
        "quantity_unit IS NULL OR quantity_unit IN ('tablet','strip')",
    )
    op.create_foreign_key(
        "fk_sales_batch_same_store",
        "sales",
        "medicine_batches",
        ["owner_id", "batch_id"],
        ["store_id", "id"],
        ondelete="RESTRICT",
    )
    op.create_index(
        "ix_sales_owner_batch_created",
        "sales",
        ["owner_id", "batch_id", "created_at"],
    )
    op.alter_column(
        "purchases",
        "unit_price",
        existing_type=sa.Numeric(12, 2),
        type_=sa.Numeric(12, 6),
        existing_nullable=False,
    )
    op.add_column(
        "purchases",
        sa.Column("quantity_unit", sa.String(length=12), nullable=True),
    )
    op.create_check_constraint(
        "ck_purchases_quantity_unit",
        "purchases",
        "quantity_unit IS NULL OR quantity_unit IN ('tablet','strip')",
    )

    op.execute("ALTER TABLE public.sales FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.purchases FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.medicine_batches FORCE ROW LEVEL SECURITY")
    op.execute("REVOKE ALL ON public.sales FROM PUBLIC, app_runtime")
    op.execute("GRANT SELECT, INSERT ON public.sales TO app_runtime")
    op.execute("REVOKE ALL ON public.purchases FROM PUBLIC, app_runtime")
    op.execute("GRANT SELECT, INSERT ON public.purchases TO app_runtime")
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public.medicine_batches TO app_runtime"
    )
    op.execute(
        "REVOKE ALL ON SEQUENCE public.sales_id_seq, "
        "public.purchases_id_seq FROM PUBLIC, app_runtime"
    )
    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE public.sales_id_seq, "
        "public.purchases_id_seq TO app_runtime"
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because batch-level sales and "
        "Schedule X quarantine records must not be discarded."
    )
