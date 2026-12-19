"""Add click-and-pick tokens and opted-in catalog alerts."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20270103_0045"
down_revision = "20270102_0044"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("online_orders", sa.Column("pickup_token", sa.String(length=40), nullable=True))
    op.add_column("medicine_master_catalog", sa.Column("brand_name", sa.String(length=160), nullable=True))
    op.add_column("medicine_master_catalog", sa.Column("dosage_form", sa.String(length=80), nullable=True))
    op.add_column("medicine_master_catalog", sa.Column("storage_type", sa.String(length=40), nullable=True))
    op.create_index("ix_online_orders_pickup_token", "online_orders", ["pickup_token"], unique=False)

    op.create_table(
        "catalog_price_alerts",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("customer_uid", sa.String(length=128), nullable=False),
        sa.Column("medicine_id", sa.Integer(), nullable=False),
        sa.Column("exact_salt", sa.String(length=160), nullable=False),
        sa.Column("alert_types", postgresql.JSONB(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("NOW()")),
    )
    op.create_index("ix_catalog_price_alerts_customer", "catalog_price_alerts", ["customer_uid"])
    op.create_index("ix_catalog_price_alerts_medicine", "catalog_price_alerts", ["medicine_id"])
    op.execute("ALTER TABLE catalog_price_alerts ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE catalog_price_alerts FORCE ROW LEVEL SECURITY")
    op.execute("""
        CREATE POLICY catalog_price_alerts_customer ON catalog_price_alerts
        FOR ALL TO app_runtime
        USING (customer_uid = current_setting('app.user_id', true))
        WITH CHECK (customer_uid = current_setting('app.user_id', true))
    """)
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON catalog_price_alerts TO app_runtime")
    op.execute("GRANT USAGE, SELECT ON SEQUENCE catalog_price_alerts_id_seq TO app_runtime")


def downgrade():
    op.execute("DROP POLICY IF EXISTS catalog_price_alerts_customer ON catalog_price_alerts")
    op.execute("REVOKE ALL ON catalog_price_alerts FROM app_runtime")
    op.drop_table("catalog_price_alerts")
    op.drop_column("medicine_master_catalog", "storage_type")
    op.drop_column("medicine_master_catalog", "dosage_form")
    op.drop_column("medicine_master_catalog", "brand_name")
    op.drop_index("ix_online_orders_pickup_token", table_name="online_orders")
    op.drop_column("online_orders", "pickup_token")
