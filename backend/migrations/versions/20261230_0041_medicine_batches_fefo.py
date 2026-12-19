"""Create store-scoped medicine batch inventory for FEFO allocation."""

import sqlalchemy as sa
from alembic import op


revision = "20261230_0041"
down_revision = "20261230_0040"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "medicine_batches",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("store_id", sa.String(length=128), nullable=False),
        sa.Column("medicine_id", sa.BigInteger(), nullable=False),
        sa.Column("batch_number", sa.String(length=80), nullable=False),
        sa.Column("expiry_date", sa.Date(), nullable=False),
        sa.Column("rack_location", sa.String(length=120), nullable=True),
        sa.Column("mrp", sa.Numeric(12, 2), nullable=False),
        sa.Column("purchase_rate", sa.Numeric(12, 2), nullable=False),
        sa.Column("gst_slab", sa.Numeric(5, 2), nullable=False),
        sa.Column("hsn_code", sa.String(length=16), nullable=True),
        sa.Column("units_per_strip", sa.Integer(), nullable=False),
        sa.Column(
            "total_loose_units",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.Column(
            "is_recalled",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "length(trim(batch_number)) > 0",
            name="ck_medicine_batches_batch_number_nonempty",
        ),
        sa.CheckConstraint("mrp >= 0", name="ck_medicine_batches_mrp_nonnegative"),
        sa.CheckConstraint(
            "purchase_rate >= 0",
            name="ck_medicine_batches_purchase_rate_nonnegative",
        ),
        sa.CheckConstraint(
            "gst_slab BETWEEN 0 AND 100",
            name="ck_medicine_batches_gst_slab_range",
        ),
        sa.CheckConstraint(
            "units_per_strip > 0",
            name="ck_medicine_batches_units_per_strip_positive",
        ),
        sa.CheckConstraint(
            "total_loose_units >= 0",
            name="ck_medicine_batches_total_loose_units_nonnegative",
        ),
        sa.ForeignKeyConstraint(
            ["store_id", "medicine_id"],
            ["medicines.owner_id", "medicines.id"],
            name="fk_medicine_batches_store_medicine",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "store_id",
            "medicine_id",
            "batch_number",
            name="uq_medicine_batches_store_medicine_number",
        ),
        schema="public",
    )
    op.create_index(
        "ix_medicine_batches_fefo",
        "medicine_batches",
        ["store_id", "medicine_id", "expiry_date", "batch_number"],
        schema="public",
    )
    op.execute(
        "ALTER TABLE public.medicine_batches ENABLE ROW LEVEL SECURITY"
    )
    op.execute(
        "ALTER TABLE public.medicine_batches FORCE ROW LEVEL SECURITY"
    )
    op.execute(
        """
        CREATE POLICY medicine_batches_app_runtime
        ON public.medicine_batches
        FOR ALL TO app_runtime
        USING (store_id = current_setting('app.user_id', true))
        WITH CHECK (store_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY medicine_batches_retention_select
        ON public.medicine_batches
        FOR SELECT TO app_retention
        USING (true)
        """
    )
    op.execute(
        """
        CREATE POLICY medicine_batches_retention_delete
        ON public.medicine_batches
        FOR DELETE TO app_retention
        USING (true)
        """
    )
    op.execute("REVOKE ALL ON public.medicine_batches FROM PUBLIC")
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public.medicine_batches TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.medicine_batches TO app_retention"
    )
    op.execute(
        "REVOKE ALL ON SEQUENCE public.medicine_batches_id_seq FROM PUBLIC"
    )
    op.execute(
        "GRANT USAGE, SELECT ON SEQUENCE public.medicine_batches_id_seq TO app_runtime"
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because removing batch-level stock "
        "would discard inventory and recall history."
    )
