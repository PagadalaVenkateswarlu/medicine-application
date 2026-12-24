"""Store the customer's chosen colour palette with accessibility preferences."""
from alembic import op
import sqlalchemy as sa

revision = "20270104_0046"
down_revision = "20270103_0045"
branch_labels = None
depends_on = None

ALLOWED_PALETTES = "'sage','ocean','berry','amber','indigo','teal','coral','slate'"


def upgrade():
    op.add_column(
        "customer_accessibility_preferences",
        sa.Column("palette", sa.String(length=24), nullable=False, server_default="sage"),
    )
    op.create_check_constraint(
        "ck_customer_accessibility_palette",
        "customer_accessibility_preferences",
        f"palette IN ({ALLOWED_PALETTES})",
    )


def downgrade():
    op.drop_constraint(
        "ck_customer_accessibility_palette",
        "customer_accessibility_preferences",
        type_="check",
    )
    op.drop_column("customer_accessibility_preferences", "palette")
