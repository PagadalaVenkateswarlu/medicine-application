"""Store an owner-entered GST slab snapshot on POS sales."""

import sqlalchemy as sa
from alembic import op


revision = "20270101_0043"
down_revision = "20261231_0042"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "sales",
        sa.Column("gst_slab", sa.Numeric(5, 2), nullable=True),
    )
    op.create_check_constraint(
        "ck_sales_gst_slab_supported",
        "sales",
        "gst_slab IS NULL OR gst_slab IN (5, 12, 18)",
    )
    op.execute("ALTER TABLE public.sales FORCE ROW LEVEL SECURITY")
    op.execute("GRANT SELECT, INSERT ON public.sales TO app_runtime")


def downgrade() -> None:
    op.drop_constraint("ck_sales_gst_slab_supported", "sales", type_="check")
    op.drop_column("sales", "gst_slab")
