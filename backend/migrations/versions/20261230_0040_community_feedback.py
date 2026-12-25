"""Create community feedback triage storage.

Revision ID: 20261230_0040
Revises: 20261229_0039
"""

from alembic import op

revision = "20261230_0040"
down_revision = "20261229_0039"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE public.community_feedback (
            id BIGSERIAL PRIMARY KEY,
            category TEXT NOT NULL
                CHECK (category IN (
                    'medicine_info',
                    'stock_accuracy',
                    'feature_idea',
                    'ui_accessibility',
                    'safety_concern'
                )),
            rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
            message TEXT NOT NULL CHECK (char_length(message) BETWEEN 8 AND 1000),
            route_path TEXT NOT NULL CHECK (char_length(route_path) BETWEEN 1 AND 255),
            locale TEXT NOT NULL CHECK (char_length(locale) BETWEEN 2 AND 16),
            app_variant TEXT NOT NULL
                CHECK (app_variant IN ('consumer_web', 'consumer_mobile', 'pharmacy_pos')),
            triage_status TEXT NOT NULL DEFAULT 'new'
                CHECK (triage_status IN ('new', 'reviewed', 'planned', 'resolved', 'dismissed')),
            triage_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX community_feedback_created_at_idx ON public.community_feedback (created_at DESC)")
    op.execute("ALTER TABLE public.community_feedback ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.community_feedback FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY community_feedback_app_insert ON public.community_feedback
        FOR INSERT TO app_runtime
        WITH CHECK (true)
        """
    )
    op.execute(
        """
        CREATE POLICY community_feedback_admin_select ON public.community_feedback
        FOR SELECT TO app_runtime
        USING (
            COALESCE(current_setting('app.user_role', true), '') = 'platform_admin'
            AND COALESCE(current_setting('app.mfa_verified', true), 'false') = 'true'
        )
        """
    )
    op.execute(
        """
        CREATE POLICY community_feedback_admin_update ON public.community_feedback
        FOR UPDATE TO app_runtime
        USING (
            COALESCE(current_setting('app.user_role', true), '') = 'platform_admin'
            AND COALESCE(current_setting('app.mfa_verified', true), 'false') = 'true'
        )
        WITH CHECK (
            COALESCE(current_setting('app.user_role', true), '') = 'platform_admin'
            AND COALESCE(current_setting('app.mfa_verified', true), 'false') = 'true'
        )
        """
    )
    op.execute("GRANT SELECT, INSERT, UPDATE ON public.community_feedback TO app_runtime")
    op.execute("GRANT USAGE, SELECT ON SEQUENCE public.community_feedback_id_seq TO app_runtime")
    op.execute(
        """
        CREATE VIEW public.community_feedback_triage AS
        SELECT id, category, rating, message, route_path, locale, app_variant, triage_status,
               triage_updated_at, created_at
        FROM public.community_feedback
        """
    )
    op.execute("GRANT SELECT ON public.community_feedback_triage TO app_runtime")


def downgrade() -> None:
    op.execute("REVOKE SELECT ON public.community_feedback_triage FROM app_runtime")
    op.execute("DROP VIEW IF EXISTS public.community_feedback_triage")
    op.execute("REVOKE SELECT, INSERT, UPDATE ON public.community_feedback FROM app_runtime")
    op.execute("REVOKE USAGE, SELECT ON SEQUENCE public.community_feedback_id_seq FROM app_runtime")
    op.execute("DROP POLICY IF EXISTS community_feedback_admin_update ON public.community_feedback")
    op.execute("DROP POLICY IF EXISTS community_feedback_admin_select ON public.community_feedback")
    op.execute("DROP POLICY IF EXISTS community_feedback_app_insert ON public.community_feedback")
    op.execute("ALTER TABLE public.community_feedback NO FORCE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.community_feedback DISABLE ROW LEVEL SECURITY")
    op.execute("DROP TABLE IF EXISTS public.community_feedback")
