"""Add scoped storage for synthetic market-parity workflows."""

import sqlalchemy as sa
from alembic import op

revision = "20261220_0030"
down_revision = "20261219_0029"
branch_labels = None
depends_on = None


_CUSTOMER_TABLES = (
    "teleconsult_sessions",
    "abdm_consent_requests",
    "lab_bookings",
    "clinic_pad_sessions",
    "push_devices",
    "customer_erasure_requests",
)


def _enable_customer_rls(table: str) -> None:
    op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE public.{table} FORCE ROW LEVEL SECURITY")
    op.execute(
        f"""
        CREATE POLICY {table}_subject_access ON public.{table}
        USING (subject_uid = current_setting('app.actor_id', true))
        WITH CHECK (subject_uid = current_setting('app.actor_id', true))
        """
    )


def upgrade() -> None:
    op.add_column(
        "online_orders",
        sa.Column("order_group_id", sa.Uuid(), nullable=True),
    )
    op.create_index(
        "ix_online_orders_order_group_id",
        "online_orders",
        ["order_group_id"],
    )

    op.create_table(
        "teleconsult_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="synthetic_preview"),
        sa.Column("consent_notice_version", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('synthetic_preview', 'requested', 'cancelled')",
            name="ck_teleconsult_sessions_status",
        ),
    )
    op.create_index(
        "ix_teleconsult_sessions_subject_created",
        "teleconsult_sessions",
        ["subject_uid", "created_at"],
    )

    op.create_table(
        "abdm_consent_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("purpose", sa.String(160), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("consent_notice_version", sa.String(40), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending_provider"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("subject_uid", "idempotency_key", name="uq_abdm_consent_subject_idempotency"),
        sa.CheckConstraint(
            "status IN ('pending_provider', 'synthetic_preview', 'processing', 'failed', 'cancelled')",
            name="ck_abdm_consent_requests_status",
        ),
    )
    op.create_index(
        "ix_abdm_consent_requests_subject_created",
        "abdm_consent_requests",
        ["subject_uid", "created_at"],
    )

    op.create_table(
        "lab_bookings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("provider_code", sa.String(80), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("consent_notice_version", sa.String(40), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="synthetic_preview"),
        sa.Column("request_enc", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("subject_uid", "idempotency_key", name="uq_lab_bookings_subject_idempotency"),
        sa.CheckConstraint(
            "status IN ('synthetic_preview', 'processing', 'requested', 'failed', 'cancelled')",
            name="ck_lab_bookings_status",
        ),
    )
    op.create_index(
        "ix_lab_bookings_subject_created",
        "lab_bookings",
        ["subject_uid", "created_at"],
    )

    op.create_table(
        "erp_sync_runs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("owner_uid", sa.String(128), nullable=False),
        sa.Column("provider_code", sa.String(80), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("payload_hash", sa.String(64), nullable=False),
        sa.Column("updated_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("owner_uid", "idempotency_key", name="uq_erp_sync_owner_idempotency"),
        sa.CheckConstraint("updated_count >= 0", name="ck_erp_sync_updated_count"),
    )
    op.create_index("ix_erp_sync_runs_owner_created", "erp_sync_runs", ["owner_uid", "created_at"])

    op.create_table(
        "clinic_pad_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("status", sa.String(32), nullable=False, server_default="synthetic_preview"),
        sa.Column("consent_notice_version", sa.String(40), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('synthetic_preview', 'expired', 'cancelled')",
            name="ck_clinic_pad_sessions_status",
        ),
    )
    op.create_index(
        "ix_clinic_pad_sessions_subject_created",
        "clinic_pad_sessions",
        ["subject_uid", "created_at"],
    )

    op.create_table(
        "push_devices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("device_id_hash", sa.String(64), nullable=False),
        sa.Column("platform", sa.String(16), nullable=False),
        sa.Column("token_enc", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("subject_uid", "device_id_hash", name="uq_push_device_subject_device"),
        sa.CheckConstraint("platform IN ('ios', 'android')", name="ck_push_devices_platform"),
    )
    op.create_index("ix_push_devices_subject_active", "push_devices", ["subject_uid", "revoked_at"])

    op.create_table(
        "customer_erasure_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending_policy_review"),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "status IN ('pending_policy_review', 'processing', 'completed', 'rejected')",
            name="ck_customer_erasure_requests_status",
        ),
    )
    op.create_index(
        "ix_customer_erasure_requests_subject_created",
        "customer_erasure_requests",
        ["subject_uid", "created_at"],
    )
    op.create_index(
        "uq_customer_erasure_requests_pending_subject",
        "customer_erasure_requests",
        ["subject_uid"],
        unique=True,
        postgresql_where=sa.text("status = 'pending_policy_review'"),
    )

    for table in _CUSTOMER_TABLES:
        _enable_customer_rls(table)
        if table == "push_devices":
            op.execute(
                f"GRANT SELECT, INSERT, UPDATE, DELETE ON public.{table} TO app_runtime"
            )
        elif table == "clinic_pad_sessions":
            op.execute(
                f"GRANT SELECT, INSERT, UPDATE ON public.{table} TO app_runtime"
            )
        elif table in {"lab_bookings", "abdm_consent_requests"}:
            op.execute(
                f"GRANT SELECT, INSERT, UPDATE ON public.{table} TO app_runtime"
            )
        else:
            op.execute(f"GRANT SELECT, INSERT ON public.{table} TO app_runtime")

    op.execute(
        """
        CREATE POLICY clinic_pad_sessions_code_resolve
        ON public.clinic_pad_sessions FOR SELECT
        USING (code_hash = current_setting('app.clinic_pad_code_hash', true))
        """
    )
    op.execute(
        """
        CREATE POLICY push_devices_order_owner_read
        ON public.push_devices FOR SELECT
        USING (
            EXISTS (
                SELECT 1 FROM public.online_orders order_row
                WHERE order_row.id = NULLIF(current_setting('app.push_order_id', true), '')::bigint
                  AND order_row.owner_id = current_setting('app.user_id', true)
                  AND order_row.customer_uid = push_devices.subject_uid
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY customer_consents_order_owner_read
        ON public.customer_consents FOR SELECT
        USING (
            EXISTS (
                SELECT 1 FROM public.online_orders order_row
                WHERE order_row.id = NULLIF(current_setting('app.push_order_id', true), '')::bigint
                  AND order_row.owner_id = current_setting('app.user_id', true)
                  AND order_row.customer_uid = customer_consents.subject_uid
            )
        )
        """
    )

    op.execute("ALTER TABLE public.erp_sync_runs ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.erp_sync_runs FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY erp_sync_runs_owner_access ON public.erp_sync_runs
        USING (owner_uid = current_setting('app.user_id', true))
        WITH CHECK (owner_uid = current_setting('app.user_id', true))
        """
    )
    op.execute("GRANT SELECT, INSERT ON public.erp_sync_runs TO app_runtime")


def downgrade() -> None:
    op.execute(
        "DROP POLICY IF EXISTS customer_consents_order_owner_read "
        "ON public.customer_consents"
    )
    op.execute(
        "DROP POLICY IF EXISTS push_devices_order_owner_read ON public.push_devices"
    )
    op.execute("DROP POLICY IF EXISTS erp_sync_runs_owner_access ON public.erp_sync_runs")
    op.drop_table("erp_sync_runs")
    op.drop_index(
        "uq_customer_erasure_requests_pending_subject",
        table_name="customer_erasure_requests",
    )
    for table in reversed(_CUSTOMER_TABLES):
        op.execute(f"DROP POLICY IF EXISTS {table}_subject_access ON public.{table}")
        op.drop_table(table)
    op.drop_index("ix_online_orders_order_group_id", table_name="online_orders")
    op.drop_column("online_orders", "order_group_id")
