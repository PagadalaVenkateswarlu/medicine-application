"""Add exact batch-level inventory and purchase metadata."""

import sqlalchemy as sa
from alembic import op


revision = "20261228_0038"
down_revision = "20261227_0037"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "medicines",
        sa.Column("batch_number", sa.Text(), nullable=True),
    )
    op.add_column(
        "medicines",
        sa.Column("batch_expiry_date", sa.Date(), nullable=True),
    )
    op.add_column(
        "purchases",
        sa.Column("batch_number", sa.Text(), nullable=True),
    )
    op.add_column(
        "purchases",
        sa.Column("batch_expiry_date", sa.Date(), nullable=True),
    )

    op.create_index(
        "ix_medicines_owner_batch_number",
        "medicines",
        ["owner_id", "batch_number"],
    )
    op.create_index(
        "ix_medicines_owner_batch_expiry",
        "medicines",
        ["owner_id", "batch_expiry_date"],
    )
    op.create_index(
        "ix_purchases_owner_batch_number",
        "purchases",
        ["owner_id", "batch_number"],
    )
    op.create_index(
        "ix_purchases_owner_batch_expiry",
        "purchases",
        ["owner_id", "batch_expiry_date"],
    )

    op.execute(
        """
        CREATE POLICY medicines_batch_app_runtime
        ON public.medicines
        AS PERMISSIVE
        FOR ALL
        TO app_runtime
        USING (owner_id = current_setting('app.user_id', true))
        WITH CHECK (owner_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY medicines_batch_app_retention
        ON public.medicines
        AS PERMISSIVE
        FOR ALL
        TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute(
        """
        CREATE POLICY purchases_batch_app_runtime
        ON public.purchases
        AS PERMISSIVE
        FOR ALL
        TO app_runtime
        USING (owner_id = current_setting('app.user_id', true))
        WITH CHECK (owner_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY purchases_batch_app_retention
        ON public.purchases
        AS PERMISSIVE
        FOR ALL
        TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )

    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON public.medicines TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.medicines TO app_retention"
    )
    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchases TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE ON public.purchases TO app_retention"
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because exact batch and expiry records "
        "cannot be safely reconstructed after removal."
    )
