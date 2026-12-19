import os
from datetime import date, datetime, time, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from fastapi import HTTPException

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test:test@localhost:5432/medicine",
)
os.environ.setdefault("GOOGLE_CLOUD_PROJECT", "test-project")

from app.api.caregiver import (
    CaregiverLinkInput,
    _is_unexpired,
    accept_caregiver_link,
    caregiver_dashboard,
    list_caregiver_invitations,
)
from app.auth import AuthenticatedUser


def test_caregiver_link_cannot_be_accepted_without_patient_active_consent():
    db = Mock()
    link_query = Mock()
    link_query.mappings.return_value.first.return_value = None
    db.execute.side_effect = [Mock(), link_query]
    caregiver = AuthenticatedUser(
        uid="caregiver-1",
        email="caregiver@example.test",
        name=None,
        role="customer",
    )

    with patch("app.api.caregiver.require_feature"), pytest.raises(HTTPException) as error:
        accept_caregiver_link(
            CaregiverLinkInput(patient_uid="patient-1", relationship_label="Daughter"),
            caregiver,
            db,
        )

    assert error.value.status_code == 403
    assert db.commit.call_count == 0


def test_caregiver_link_activates_only_an_existing_patient_invitation():
    pending_link = Mock()
    pending_link.mappings.return_value.first.return_value = {
        "id": "link-1",
        "consent_status": "PENDING_CAREGIVER",
    }
    activated_link = Mock()
    activated_link.mappings.return_value.first.return_value = {"id": "link-1"}
    db = Mock()
    db.execute.side_effect = [Mock(), pending_link, activated_link]
    db.scalar.return_value = SimpleNamespace(id=7)
    caregiver = AuthenticatedUser(
        uid="caregiver-1",
        email="caregiver@example.test",
        name=None,
        role="customer",
    )

    with patch("app.api.caregiver.require_feature"):
        result = accept_caregiver_link(
            CaregiverLinkInput(patient_uid="patient-1", relationship_label="Parent"),
            caregiver,
            db,
        )

    assert result["consent_status"] == "ACTIVE"
    assert result["relationship_label"] == "Parent"
    assert db.commit.call_count == 1


def test_caregiver_invitation_list_is_scoped_to_the_authenticated_patient():
    created_at = datetime(2026, 1, 2, tzinfo=timezone.utc)
    db = Mock()
    db.scalars.return_value.all.return_value = [
        SimpleNamespace(id=17, status="accepted", created_at=created_at)
    ]
    patient = AuthenticatedUser(
        uid="patient-1",
        email="patient@example.test",
        name=None,
        role="customer",
    )

    with patch("app.api.caregiver.require_feature"):
        result = list_caregiver_invitations(patient, db)

    assert result == [
        {
            "id": 17,
            "status": "accepted",
            "created_at": created_at.isoformat(),
        }
    ]
    db.execute.assert_called_once()


def test_dashboard_scopes_active_links_and_does_not_infer_unavailable_metrics():
    links_query = Mock()
    links_query.mappings.return_value.all.return_value = [
        {"id": "link-1", "patient_uid": "patient-1", "relationship_label": "Parent"}
    ]
    today = datetime.now(timezone.utc).date()
    reminder_query = Mock()
    reminder_query.mappings.return_value.all.return_value = [
        {
            "id": 11,
            "created_at": datetime.combine(today - timedelta(days=10), time.min, timezone.utc),
            "period": "night",
            "scheduled_time": "20:30",
        }
    ]
    dose_log_query = Mock()
    dose_log_query.mappings.return_value.all.return_value = [
        {
            "reminder_id": 11,
            "taken_at": datetime.combine(today - timedelta(days=day), time(12), timezone.utc),
        }
        for day in (1, 2, 3)
    ]
    cabinet_query = Mock()
    cabinet_query.mappings.return_value.all.return_value = [
        {
            "medicine_name": "Sample medicine",
            "strength": "10 mg",
            "quantity": 12,
            "expiry_date": "2099-12",
        },
        {
            "medicine_name": "Expired medicine",
            "strength": None,
            "quantity": 4,
            "expiry_date": "2000-01",
        },
    ]
    db = Mock()
    db.execute.side_effect = [
        Mock(),
        links_query,
        reminder_query,
        dose_log_query,
        cabinet_query,
    ]
    caregiver = AuthenticatedUser(
        uid="caregiver-1",
        email="caregiver@example.test",
        name=None,
        role="customer",
    )

    with (
        patch("app.api.caregiver.require_feature"),
        patch("app.api.caregiver.feature_enabled", return_value=True),
    ):
        result = caregiver_dashboard(caregiver, db)

    assert result["items"] == [
        {
            "id": "link-1",
            "name": "Linked family member",
            "city": None,
            "relationship": "Parent",
            "adherencePct": 43,
            "daysOfStockLeft": None,
            "nextRefillTotal": None,
            "cabinetItemCount": 1,
            "remainingQuantity": 12,
            "cabinetItems": [
                {
                    "medicine_name": "Sample medicine",
                    "strength": "10 mg",
                    "quantity": 12,
                }
            ],
        }
    ]


@pytest.mark.parametrize(
    ("expiry", "today", "expected"),
    [
        ("2099-12", date(2026, 1, 1), True),
        ("2000-01-01", date(2026, 1, 1), False),
        ("not-a-date", date(2026, 1, 1), False),
    ],
)
def test_cabinet_expiry_handling(expiry, today, expected):
    assert _is_unexpired(expiry, today) is expected
