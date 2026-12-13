"""Add RLS-scoped customer accessibility preferences."""

import sqlalchemy as sa
from alembic import op


revision = "20261229_0039"
down_revision = "20261228_0038"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customer_accessibility_preferences",
        sa.Column("subject_uid", sa.String(128), primary_key=True),
        sa.Column("high_contrast", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("text_scale", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "text_scale BETWEEN 80 AND 200",
            name="ck_customer_accessibility_text_scale",
        ),
    )
    op.execute(
        "ALTER TABLE public.customer_accessibility_preferences ENABLE ROW LEVEL SECURITY"
    )
    op.execute(
        "ALTER TABLE public.customer_accessibility_preferences FORCE ROW LEVEL SECURITY"
    )
    op.execute(
        """
        CREATE POLICY customer_accessibility_subject
        ON public.customer_accessibility_preferences
        FOR ALL TO app_runtime
        USING (subject_uid = current_setting('app.user_id', true))
        WITH CHECK (subject_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY customer_accessibility_retention
        ON public.customer_accessibility_preferences
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE "
        "ON public.customer_accessibility_preferences TO app_runtime"
    )
    op.execute(
        "GRANT SELECT, DELETE "
        "ON public.customer_accessibility_preferences TO app_retention"
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because accessibility preferences "
        "must not be silently erased."
    )
