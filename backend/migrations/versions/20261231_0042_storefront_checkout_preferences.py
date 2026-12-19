"""Add fulfillment preferences and product storage metadata."""

import sqlalchemy as sa
from alembic import op


revision = "20261231_0042"
down_revision = "20261230_0041"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "medicines",
        sa.Column("storage_type", sa.String(length=20), nullable=True),
    )
    op.create_check_constraint(
        "ck_medicines_storage_type",
        "medicines",
        "storage_type IS NULL OR storage_type IN ('AMBIENT','COLD_CHAIN')",
    )
    op.alter_column("online_orders", "delivery_address", nullable=True)
    op.add_column(
        "online_orders",
        sa.Column(
            "fulfillment_preference",
            sa.String(length=20),
            server_default="home_delivery",
            nullable=False,
        ),
    )
    op.add_column(
        "online_orders",
        sa.Column("requested_fulfillment_window", sa.String(length=120), nullable=True),
    )
    op.create_check_constraint(
        "ck_online_orders_fulfillment_preference",
        "online_orders",
        "fulfillment_preference IN ('home_delivery','store_pickup')",
    )
    op.execute("ALTER TABLE public.medicines FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.online_orders FORCE ROW LEVEL SECURITY")
    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON public.medicines TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public.online_orders TO app_runtime"
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_online_orders_fulfillment_preference",
        "online_orders",
        type_="check",
    )
    op.drop_column("online_orders", "requested_fulfillment_window")
    op.drop_column("online_orders", "fulfillment_preference")
    op.alter_column("online_orders", "delivery_address", nullable=False)
    op.drop_constraint("ck_medicines_storage_type", "medicines", type_="check")
    op.drop_column("medicines", "storage_type")
