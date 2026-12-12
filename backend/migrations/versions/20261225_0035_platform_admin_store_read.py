"""Allow MFA platform admins to read one explicitly selected store for onboarding."""

from alembic import op

revision = "20261225_0035"
down_revision = "20261224_0034"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE POLICY stores_platform_admin_scoped
        ON public.stores
        FOR SELECT
        USING (
            current_setting('app.platform_admin', true) = 'true'
            AND id = current_setting('app.admin_store_id', true)
        )
        """
    )
    op.execute(
        """
        CREATE POLICY medicines_platform_admin_scoped
        ON public.medicines
        FOR SELECT
        USING (
            current_setting('app.platform_admin', true) = 'true'
            AND owner_id = current_setting('app.admin_store_id', true)
        )
        """
    )
    op.execute(
        """
        CREATE POLICY workspace_collections_platform_admin_scoped
        ON public.workspace_collections
        FOR SELECT
        USING (
            current_setting('app.platform_admin', true) = 'true'
            AND owner_id = current_setting('app.admin_store_id', true)
        )
        """
    )


def downgrade() -> None:
    raise NotImplementedError(
        "This migration is forward-only to preserve reviewed platform-admin access."
    )
