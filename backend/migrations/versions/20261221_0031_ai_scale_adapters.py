"""Add encrypted biomarkers, stock reservations, shipment telemetry, and erasure receipts."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "20261221_0031"
down_revision = "20261220_0030"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "medicines",
        sa.Column("reserved_qty", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_check_constraint(
        "ck_medicines_reserved_qty",
        "medicines",
        "reserved_qty >= 0 AND reserved_qty <= stock",
    )
    op.execute(
        """
        CREATE POLICY medicines_public_stock_reservation
        ON public.medicines
        FOR UPDATE TO app_runtime
        USING (
            id = NULLIF(current_setting('app.stock_reservation_medicine_id', true), '')::integer
            AND owner_id = current_setting('app.stock_reservation_owner_id', true)
            AND current_setting('app.stock_reservation_customer_uid', true) =
                current_setting('app.user_id', true)
            AND public_listed IS TRUE
        )
        WITH CHECK (
            id = NULLIF(current_setting('app.stock_reservation_medicine_id', true), '')::integer
            AND owner_id = current_setting('app.stock_reservation_owner_id', true)
            AND current_setting('app.stock_reservation_customer_uid', true) =
                current_setting('app.user_id', true)
            AND public_listed IS TRUE
            AND reserved_qty >= 0
            AND reserved_qty <= stock
        )
        """
    )
    op.execute("GRANT UPDATE (reserved_qty) ON public.medicines TO app_runtime")
    op.add_column(
        "online_orders",
        sa.Column("stock_reserved", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )

    op.create_table(
        "patient_biomarkers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("subject_uid", sa.String(128), nullable=False),
        sa.Column("values_enc", sa.Text(), nullable=False),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "source IN ('local_pdf', 'synthetic_biomarker', 'vertex_gemini')",
            name="ck_patient_biomarkers_source",
        ),
    )
    op.create_index(
        "ix_patient_biomarkers_subject_created",
        "patient_biomarkers",
        ["subject_uid", "created_at"],
    )
    op.execute("ALTER TABLE public.patient_biomarkers ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.patient_biomarkers FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY patient_biomarkers_subject_access
        ON public.patient_biomarkers
        FOR ALL TO app_runtime
        USING (subject_uid = current_setting('app.user_id', true))
        WITH CHECK (subject_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY patient_biomarkers_retention
        ON public.patient_biomarkers
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute("GRANT SELECT, INSERT, DELETE ON public.patient_biomarkers TO app_runtime")
    op.execute("GRANT SELECT, DELETE ON public.patient_biomarkers TO app_retention")

    op.create_table(
        "shipments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "order_id",
            sa.BigInteger(),
            sa.ForeignKey("online_orders.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "owner_id",
            sa.String(128),
            sa.ForeignKey("stores.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("customer_uid", sa.String(128), nullable=False),
        sa.Column("pickup_latitude", sa.Float(), nullable=False),
        sa.Column("pickup_longitude", sa.Float(), nullable=False),
        sa.Column("drop_latitude", sa.Float(), nullable=False),
        sa.Column("drop_longitude", sa.Float(), nullable=False),
        sa.Column("cold_chain_required", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("status", sa.String(32), nullable=False, server_default="OUT_FOR_DELIVERY"),
        sa.Column("telemetry_json", postgresql.JSONB(astext_type=sa.Text())),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.CheckConstraint(
            "pickup_latitude BETWEEN -90 AND 90 AND drop_latitude BETWEEN -90 AND 90",
            name="ck_shipments_latitude_bounds",
        ),
        sa.CheckConstraint(
            "pickup_longitude BETWEEN -180 AND 180 AND drop_longitude BETWEEN -180 AND 180",
            name="ck_shipments_longitude_bounds",
        ),
        sa.CheckConstraint(
            "status IN ('OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')",
            name="ck_shipments_status",
        ),
        sa.UniqueConstraint("order_id", name="uq_shipments_order"),
    )
    op.create_index("ix_shipments_owner_created", "shipments", ["owner_id", "created_at"])
    op.create_index("ix_shipments_customer_created", "shipments", ["customer_uid", "created_at"])
    op.execute("ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE public.shipments FORCE ROW LEVEL SECURITY")
    op.execute(
        """
        CREATE POLICY shipments_owner_access
        ON public.shipments
        FOR ALL TO app_runtime
        USING (owner_id = current_setting('app.user_id', true))
        WITH CHECK (owner_id = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY shipments_customer_read
        ON public.shipments
        FOR SELECT TO app_runtime
        USING (customer_uid = current_setting('app.actor_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY shipments_retention
        ON public.shipments
        FOR ALL TO app_retention
        USING (true)
        WITH CHECK (true)
        """
    )
    op.execute("GRANT SELECT, INSERT, UPDATE ON public.shipments TO app_runtime")
    op.execute("GRANT SELECT, DELETE ON public.shipments TO app_retention")
    op.execute(
        """
        CREATE POLICY shipments_customer_erasure
        ON public.shipments
        FOR UPDATE TO app_runtime
        USING (customer_uid = current_setting('app.erasure_subject_uid', true))
        WITH CHECK (
            customer_uid = current_setting('app.erasure_replacement_uid', true)
            AND current_setting('app.erasure_replacement_uid', true) <> ''
        )
        """
    )

    op.alter_column("privacy_request_log", "owner_id", existing_type=sa.String(128), nullable=True)
    op.add_column("privacy_request_log", sa.Column("subject_uid", sa.String(128)))
    op.add_column(
        "privacy_request_log",
        sa.Column("itemized_counts", postgresql.JSONB(astext_type=sa.Text())),
    )
    op.add_column("privacy_request_log", sa.Column("previous_receipt_hash", sa.String(64)))
    op.add_column("privacy_request_log", sa.Column("receipt_hash", sa.String(64)))
    op.add_column(
        "privacy_request_log",
        sa.Column("dry_run", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.execute(
        """
        CREATE POLICY privacy_request_customer_receipts
        ON public.privacy_request_log
        FOR SELECT TO app_runtime
        USING (subject_uid = current_setting('app.user_id', true))
        """
    )
    op.execute(
        """
        CREATE POLICY privacy_request_customer_receipt_insert
        ON public.privacy_request_log
        FOR INSERT TO app_runtime
        WITH CHECK (
            subject_uid = current_setting('app.user_id', true)
            AND owner_id IS NULL
            AND request_type = 'dpdp_erasure'
            AND verification_method = 'identity_platform'
            AND receipt_hash IS NOT NULL
        )
        """
    )
    op.execute("GRANT SELECT, INSERT ON public.privacy_request_log TO app_runtime")
    op.execute("GRANT SELECT ON public.privacy_request_log TO app_retention")
    op.execute("GRANT USAGE, SELECT ON SEQUENCE public.privacy_request_log_id_seq TO app_runtime")

    op.execute(
        """
        CREATE POLICY online_orders_customer_erasure
        ON public.online_orders
        FOR UPDATE TO app_runtime
        USING (customer_uid = current_setting('app.erasure_subject_uid', true))
        WITH CHECK (
            customer_uid = current_setting('app.erasure_replacement_uid', true)
            AND current_setting('app.erasure_replacement_uid', true) <> ''
        )
        """
    )
    op.execute("GRANT UPDATE ON public.online_orders TO app_runtime")
    op.execute(
        """
        CREATE POLICY medicines_customer_erasure_release
        ON public.medicines
        FOR UPDATE TO app_runtime
        USING (
            id = NULLIF(current_setting('app.erasure_medicine_id', true), '')::integer
            AND current_setting('app.erasure_subject_uid', true) <> ''
            AND EXISTS (
                SELECT 1
                FROM public.online_orders order_row
                WHERE order_row.id =
                    NULLIF(current_setting('app.erasure_order_id', true), '')::bigint
                  AND order_row.owner_id = medicines.owner_id
                  AND order_row.customer_uid =
                    current_setting('app.erasure_subject_uid', true)
                  AND order_row.stock_reserved IS TRUE
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(order_row.items) AS item(value)
                      WHERE item.value->>'drug_id' = medicines.id::text
                         OR item.value->>'medicine_id' = medicines.id::text
                  )
            )
        )
        WITH CHECK (
            id = NULLIF(current_setting('app.erasure_medicine_id', true), '')::integer
            AND current_setting('app.erasure_subject_uid', true) <> ''
            AND EXISTS (
                SELECT 1
                FROM public.online_orders order_row
                WHERE order_row.id =
                    NULLIF(current_setting('app.erasure_order_id', true), '')::bigint
                  AND order_row.owner_id = medicines.owner_id
                  AND order_row.customer_uid =
                    current_setting('app.erasure_subject_uid', true)
                  AND order_row.stock_reserved IS TRUE
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(order_row.items) AS item(value)
                      WHERE item.value->>'drug_id' = medicines.id::text
                         OR item.value->>'medicine_id' = medicines.id::text
                  )
            )
        )
        """
    )
    op.execute("GRANT UPDATE (reserved_qty) ON public.medicines TO app_runtime")
    op.execute(
        """
        CREATE POLICY store_chat_messages_customer_erasure
        ON public.store_chat_messages
        FOR DELETE TO app_runtime
        USING (customer_uid = current_setting('app.erasure_subject_uid', true))
        """
    )
    op.execute("GRANT DELETE ON public.store_chat_messages TO app_runtime")
    op.execute("GRANT DELETE ON public.caregiver_links TO app_runtime")
    op.execute(
        """
        CREATE POLICY cdsco_recall_public_read
        ON public.cdsco_recall_registry
        FOR SELECT TO app_runtime
        USING (true)
        """
    )
    op.execute("GRANT SELECT ON public.cdsco_recall_registry TO app_runtime")

    op.add_column(
        "customer_erasure_requests",
        sa.Column("identity_disable_status", sa.String(16), nullable=False, server_default="not_requested"),
    )
    op.create_check_constraint(
        "ck_customer_erasure_identity_disable_status",
        "customer_erasure_requests",
        "identity_disable_status IN ('not_requested', 'pending', 'disabled')",
    )
    op.execute("GRANT SELECT, INSERT, UPDATE ON public.customer_erasure_requests TO app_runtime")


def downgrade() -> None:
    op.execute("REVOKE UPDATE ON public.customer_erasure_requests FROM app_runtime")
    op.execute("DROP POLICY IF EXISTS medicines_public_stock_reservation ON public.medicines")
    op.execute("REVOKE UPDATE (reserved_qty) ON public.medicines FROM app_runtime")
    op.drop_constraint(
        "ck_customer_erasure_identity_disable_status",
        "customer_erasure_requests",
        type_="check",
    )
    op.drop_column("customer_erasure_requests", "identity_disable_status")
    op.execute("DROP POLICY IF EXISTS cdsco_recall_public_read ON public.cdsco_recall_registry")
    op.execute("REVOKE SELECT ON public.cdsco_recall_registry FROM app_runtime")
    op.execute("DROP POLICY IF EXISTS store_chat_messages_customer_erasure ON public.store_chat_messages")
    op.execute("REVOKE DELETE ON public.store_chat_messages FROM app_runtime")
    op.execute("DROP POLICY IF EXISTS medicines_customer_erasure_release ON public.medicines")
    op.execute("DROP POLICY IF EXISTS online_orders_customer_erasure ON public.online_orders")
    op.execute("DROP POLICY IF EXISTS privacy_request_customer_receipt_insert ON public.privacy_request_log")
    op.execute("DROP POLICY IF EXISTS privacy_request_customer_receipts ON public.privacy_request_log")
    op.execute("REVOKE USAGE, SELECT ON SEQUENCE public.privacy_request_log_id_seq FROM app_runtime")
    op.execute("REVOKE SELECT, INSERT ON public.privacy_request_log FROM app_runtime")
    op.execute("REVOKE SELECT ON public.privacy_request_log FROM app_retention")
    op.drop_column("privacy_request_log", "dry_run")
    op.drop_column("privacy_request_log", "receipt_hash")
    op.drop_column("privacy_request_log", "previous_receipt_hash")
    op.drop_column("privacy_request_log", "itemized_counts")
    op.drop_column("privacy_request_log", "subject_uid")
    op.alter_column("privacy_request_log", "owner_id", existing_type=sa.String(128), nullable=False)
    op.execute("REVOKE DELETE ON public.caregiver_links FROM app_runtime")
    op.drop_index("ix_shipments_customer_created", table_name="shipments")
    op.drop_index("ix_shipments_owner_created", table_name="shipments")
    op.execute("DROP POLICY IF EXISTS shipments_customer_erasure ON public.shipments")
    op.execute("DROP POLICY IF EXISTS shipments_retention ON public.shipments")
    op.execute("DROP POLICY IF EXISTS shipments_customer_read ON public.shipments")
    op.execute("DROP POLICY IF EXISTS shipments_owner_access ON public.shipments")
    op.execute("REVOKE SELECT, DELETE ON public.shipments FROM app_retention")
    op.execute("REVOKE SELECT, INSERT, UPDATE ON public.shipments FROM app_runtime")
    op.drop_table("shipments")
    op.execute("DROP POLICY IF EXISTS patient_biomarkers_retention ON public.patient_biomarkers")
    op.execute("DROP POLICY IF EXISTS patient_biomarkers_subject_access ON public.patient_biomarkers")
    op.execute("REVOKE SELECT, DELETE ON public.patient_biomarkers FROM app_retention")
    op.execute("REVOKE SELECT, INSERT, DELETE ON public.patient_biomarkers FROM app_runtime")
    op.drop_index("ix_patient_biomarkers_subject_created", table_name="patient_biomarkers")
    op.drop_table("patient_biomarkers")
    op.drop_column("online_orders", "stock_reserved")
    op.drop_constraint("ck_medicines_reserved_qty", "medicines", type_="check")
    op.drop_column("medicines", "reserved_qty")
