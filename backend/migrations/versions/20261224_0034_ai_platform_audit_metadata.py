"""Add minimized subject attribution and metadata to existing audit events."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261224_0034"
down_revision = "20261223_0033"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "audit_events",
        sa.Column("subject_uid", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "audit_events",
        sa.Column(
            "metadata_json",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
    )
    op.alter_column("audit_events", "owner_id", nullable=True)
    op.execute("DROP POLICY IF EXISTS audit_read ON public.audit_events")
    op.execute("DROP POLICY IF EXISTS audit_insert ON public.audit_events")
    op.execute(
        """
        CREATE POLICY audit_read ON public.audit_events
        FOR SELECT
        USING (
            current_user = 'app_retention'
            OR owner_id = current_setting('app.user_id', true)
            OR subject_uid = current_setting('app.user_id', true)
        )
        """
    )
    op.execute(
        """
        CREATE POLICY audit_insert ON public.audit_events
        FOR INSERT
        WITH CHECK (
            current_user = 'app_retention'
            OR (
                actor_id = current_setting('app.actor_id', true)
                AND (
                    owner_id = current_setting('app.user_id', true)
                    OR (
                        owner_id IS NULL
                        AND subject_uid = current_setting('app.user_id', true)
                    )
                )
            )
        )
        """
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only because audit rows may use subject attribution."
    )
