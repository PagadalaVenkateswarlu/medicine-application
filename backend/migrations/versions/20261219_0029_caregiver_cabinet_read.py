"""Support encrypted chat storage and consented caregiver cabinet reads."""

import sqlalchemy as sa
from alembic import op

revision = "20261219_0029"
down_revision = "20261218_0028"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE public.caregiver_links
        SET consent_status = 'RECONSENT_REQUIRED'
        WHERE consent_status = 'ACTIVE'
        """
    )
    op.execute(
        "ALTER TABLE public.caregiver_links "
        "ALTER COLUMN consent_status SET DEFAULT 'PENDING_CAREGIVER'"
    )
    op.alter_column(
        "store_chat_messages",
        "body",
        existing_type=sa.String(length=1000),
        type_=sa.Text(),
        existing_nullable=False,
    )
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public.caregiver_links TO app_runtime"
    )
    op.execute(
        """
        CREATE POLICY medicine_cabinet_items_caregiver_read
        ON public.medicine_cabinet_items
        FOR SELECT TO app_runtime
        USING (
            subject_uid = current_setting('app.actor_id', true)
            OR EXISTS (
                SELECT 1
                FROM public.caregiver_links link
                WHERE link.patient_uid = medicine_cabinet_items.subject_uid
                  AND link.caregiver_uid = current_setting('app.user_id', true)
                  AND link.consent_status = 'ACTIVE'
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY medication_reminders_caregiver_read
        ON public.medication_reminders
        FOR SELECT TO app_runtime
        USING (
            customer_uid = current_setting('app.actor_id', true)
            OR EXISTS (
                SELECT 1
                FROM public.caregiver_links link
                WHERE link.patient_uid = medication_reminders.customer_uid
                  AND link.caregiver_uid = current_setting('app.user_id', true)
                  AND link.consent_status = 'ACTIVE'
            )
        )
        """
    )
    op.execute(
        """
        CREATE POLICY medication_dose_logs_caregiver_read
        ON public.medication_dose_logs
        FOR SELECT TO app_runtime
        USING (
            customer_uid = current_setting('app.actor_id', true)
            OR EXISTS (
                SELECT 1
                FROM public.caregiver_links link
                WHERE link.patient_uid = medication_dose_logs.customer_uid
                  AND link.caregiver_uid = current_setting('app.user_id', true)
                  AND link.consent_status = 'ACTIVE'
            )
        )
        """
    )


def downgrade() -> None:
    op.execute(
        "DROP POLICY IF EXISTS medication_dose_logs_caregiver_read "
        "ON public.medication_dose_logs"
    )
    op.execute(
        "DROP POLICY IF EXISTS medication_reminders_caregiver_read "
        "ON public.medication_reminders"
    )
    op.execute(
        "DROP POLICY IF EXISTS medicine_cabinet_items_caregiver_read "
        "ON public.medicine_cabinet_items"
    )
    op.alter_column(
        "store_chat_messages",
        "body",
        existing_type=sa.Text(),
        type_=sa.String(length=1000),
        existing_nullable=False,
    )
    op.execute(
        "ALTER TABLE public.caregiver_links "
        "ALTER COLUMN consent_status SET DEFAULT 'ACTIVE'"
    )
