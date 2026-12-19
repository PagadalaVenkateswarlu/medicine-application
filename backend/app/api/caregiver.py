from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import feature_enabled, require_feature
from app.models import CaregiverInvite

router = APIRouter(prefix="/api/caregiver", tags=["caregiver"])


class CaregiverInvitationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    caregiver_uid: str = Field(min_length=1, max_length=128)


class CaregiverLinkInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    patient_uid: str = Field(min_length=1, max_length=128)
    relationship_label: str = Field(min_length=1, max_length=64)

    @field_validator("relationship_label")
    @classmethod
    def normalize_relationship_label(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Relationship label cannot be blank.")
        return normalized


@router.get("/invitations")
def list_caregiver_invitations(
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> list[dict[str, object]]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    invitations = db.scalars(
        select(CaregiverInvite)
        .where(CaregiverInvite.patient_uid == user.uid)
        .order_by(CaregiverInvite.created_at.desc())
        .limit(100)
    ).all()
    return [
        {
            "id": invite.id,
            "status": invite.status,
            "created_at": invite.created_at.isoformat(),
        }
        for invite in invitations
    ]


def _set_user_context(db: Session, uid: str) -> None:
    db.execute(
        text(
            "select set_config('app.user_id', :uid, true), "
            "set_config('app.actor_id', :uid, true)"
        ),
        {"uid": uid},
    )


def _is_unexpired(expiry: str, today: date) -> bool:
    try:
        if len(expiry) == 7:
            expiry_date = datetime.strptime(expiry, "%Y-%m").date().replace(day=1)
            next_month = (expiry_date.replace(day=28) + timedelta(days=4)).replace(day=1)
            expiry_date = next_month - timedelta(days=1)
        else:
            expiry_date = date.fromisoformat(expiry)
    except ValueError:
        return False
    return expiry_date >= today


def _weekly_reminder_completion(
    db: Session,
    patient_uid: str,
    today: date,
) -> tuple[int | None, dict[str, object] | None]:
    if not feature_enabled("medication_reminders"):
        return None, None

    reminders = db.execute(
        text(
            """
            SELECT id, created_at, period, scheduled_time
            FROM medication_reminders
            WHERE customer_uid = :patient_uid AND active IS TRUE
            """
        ),
        {"patient_uid": patient_uid},
    ).mappings().all()
    if not reminders:
        return None, None

    current_days = [today - timedelta(days=offset) for offset in range(7, 0, -1)]
    previous_days = [today - timedelta(days=offset) for offset in range(14, 7, -1)]
    window_start = previous_days[0]
    window_start_at = datetime.combine(window_start, time.min, timezone.utc)
    window_end_at = datetime.combine(today, time.min, timezone.utc)
    reminder_ids = [reminder["id"] for reminder in reminders]

    dose_logs = db.execute(
        text(
            """
            SELECT reminder_id, taken_at
            FROM medication_dose_logs
            WHERE customer_uid = :patient_uid
              AND reminder_id = ANY(:reminder_ids)
              AND taken_at >= :window_start
              AND taken_at < :window_end
            """
        ),
        {
            "patient_uid": patient_uid,
            "reminder_ids": reminder_ids,
            "window_start": window_start_at,
            "window_end": window_end_at,
        },
    ).mappings().all()
    logged_doses = {
        (row["reminder_id"], row["taken_at"].date())
        for row in dose_logs
    }

    def completion(days: list[date]) -> tuple[float | None, int]:
        expected = 0
        logged = 0
        for day in days:
            for reminder in reminders:
                if reminder["created_at"].date() > day:
                    continue
                expected += 1
                logged += (reminder["id"], day) in logged_doses
        return (
            (round((logged / expected) * 100, 1), expected)
            if expected
            else (None, 0)
        )

    current_pct, current_expected = completion(current_days)
    previous_pct, previous_expected = completion(previous_days)
    candidates: list[dict[str, object]] = []
    for reminder in reminders:
        try:
            is_evening = reminder["period"] == "night" or int(
                str(reminder["scheduled_time"]).split(":", 1)[0]
            ) >= 17
        except (TypeError, ValueError):
            is_evening = False
        if not is_evening:
            continue
        consecutive_unlogged = 0
        for day in reversed(current_days):
            if reminder["created_at"].date() > day:
                break
            if (reminder["id"], day) in logged_doses:
                break
            consecutive_unlogged += 1
        if consecutive_unlogged >= 3:
            candidates.append(
                {
                    "priority": "HIGH",
                    "reason": "THREE_CONSECUTIVE_EVENING_REMINDER_GAPS",
                    "consecutive_evening_gaps": consecutive_unlogged,
                }
            )

    drop = (
        round(previous_pct - current_pct, 1)
        if current_pct is not None and previous_pct is not None
        else None
    )
    if (
        drop is not None
        and drop > 15
        and current_expected >= 3
        and previous_expected >= 3
    ):
        candidates.append(
            {
                "priority": "MEDIUM",
                "reason": "WEEK_OVER_WEEK_RECORDED_ACTION_DROP",
                "percentage_point_drop": drop,
            }
        )
    candidate = max(
        candidates,
        key=lambda item: (
            2 if item["priority"] == "HIGH" else 1,
            int(item.get("consecutive_evening_gaps", 0)),
            float(item.get("percentage_point_drop", 0)),
        ),
        default=None,
    )
    return (
        round(current_pct) if current_pct is not None else None,
        candidate,
    )


@router.post("/invitations", status_code=status.HTTP_201_CREATED)
def invite_caregiver(
    body: CaregiverInvitationInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    if body.caregiver_uid == user.uid:
        raise HTTPException(status_code=422, detail="A customer cannot invite themselves as a caregiver.")

    active_link = db.execute(
        text(
            "SELECT id::text FROM caregiver_links "
            "WHERE patient_uid = :patient_uid AND caregiver_uid = :caregiver_uid "
            "AND consent_status = 'ACTIVE'"
        ),
        {"patient_uid": user.uid, "caregiver_uid": body.caregiver_uid},
    ).first()
    if active_link is not None:
        raise HTTPException(status_code=409, detail="This caregiver is already linked.")

    invite = CaregiverInvite(patient_uid=user.uid, caregiver_uid=body.caregiver_uid)
    db.add(invite)
    db.flush()
    db.execute(
        text(
            """
            INSERT INTO caregiver_links (
                caregiver_uid, patient_uid, relationship_label, consent_status
            )
            VALUES (:caregiver_uid, :patient_uid, 'Family', 'PENDING_CAREGIVER')
            ON CONFLICT (caregiver_uid, patient_uid) DO UPDATE
            SET relationship_label = 'Family', consent_status = 'PENDING_CAREGIVER'
            WHERE caregiver_links.consent_status <> 'ACTIVE'
            """
        ),
        {"caregiver_uid": body.caregiver_uid, "patient_uid": user.uid},
    )
    db.commit()
    return {"id": invite.id, "status": invite.status, "caregiver_uid": body.caregiver_uid}


@router.patch("/invitations/{invite_id}/revoke")
def revoke_caregiver_invitation(
    invite_id: int,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    invite = db.scalar(
        select(CaregiverInvite).where(
            CaregiverInvite.id == invite_id,
            CaregiverInvite.patient_uid == user.uid,
        )
    )
    if invite is None:
        raise HTTPException(status_code=404, detail="Caregiver invitation not found.")
    if invite.status != "revoked":
        invite.status = "revoked"
        invite.revoked_at = datetime.now(timezone.utc)
        db.execute(
            text(
                "UPDATE caregiver_links SET consent_status = 'REVOKED' "
                "WHERE caregiver_uid = :caregiver_uid AND patient_uid = :patient_uid"
            ),
            {"caregiver_uid": invite.caregiver_uid, "patient_uid": user.uid},
        )
        db.commit()
    return {"id": invite.id, "status": invite.status}


@router.post("/links", status_code=status.HTTP_201_CREATED)
def accept_caregiver_link(
    body: CaregiverLinkInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    link = db.execute(
        text(
            "SELECT id::text, consent_status FROM caregiver_links "
            "WHERE caregiver_uid = :caregiver_uid AND patient_uid = :patient_uid"
        ),
        {"caregiver_uid": user.uid, "patient_uid": body.patient_uid},
    ).mappings().first()
    if link is None:
        raise HTTPException(status_code=403, detail="The patient has not invited this caregiver.")
    if link["consent_status"] == "ACTIVE":
        return {
            "id": link["id"],
            "consent_status": "ACTIVE",
            "relationship_label": body.relationship_label,
        }
    if link["consent_status"] != "PENDING_CAREGIVER":
        raise HTTPException(status_code=403, detail="The caregiver invitation is no longer active.")

    invite = db.scalar(
        select(CaregiverInvite)
        .where(
            CaregiverInvite.patient_uid == body.patient_uid,
            CaregiverInvite.caregiver_uid == user.uid,
            CaregiverInvite.status == "invited",
        )
        .order_by(CaregiverInvite.created_at.desc())
        .limit(1)
    )
    if invite is None:
        raise HTTPException(status_code=403, detail="The patient invitation is not active.")

    result = db.execute(
        text(
            """
            UPDATE caregiver_links
            SET relationship_label = :relationship_label, consent_status = 'ACTIVE'
            WHERE caregiver_uid = :caregiver_uid
              AND patient_uid = :patient_uid
              AND consent_status = 'PENDING_CAREGIVER'
            RETURNING id::text
            """
        ),
        {
            "relationship_label": body.relationship_label,
            "caregiver_uid": user.uid,
            "patient_uid": body.patient_uid,
        },
    ).mappings().first()
    if result is None:
        db.rollback()
        raise HTTPException(status_code=409, detail="The caregiver link changed; reload and try again.")
    db.commit()
    return {
        "id": result["id"],
        "consent_status": "ACTIVE",
        "relationship_label": body.relationship_label,
    }


@router.get("/dashboard")
def caregiver_dashboard(
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    links = db.execute(
        text(
            """
            SELECT id::text AS id, patient_uid, relationship_label
            FROM caregiver_links
            WHERE caregiver_uid = :caregiver_uid AND consent_status = 'ACTIVE'
            ORDER BY created_at DESC
            """
        ),
        {"caregiver_uid": user.uid},
    ).mappings().all()

    profiles: list[dict[str, object]] = []
    digest_candidates: list[dict[str, object]] = []
    today = datetime.now(timezone.utc).date()
    for link in links:
        adherence_pct, digest = _weekly_reminder_completion(
            db, link["patient_uid"], today
        )
        if digest is not None:
            digest_candidates.append(
                {
                    **digest,
                    "link_id": link["id"],
                    "member_name": "Linked family member",
                }
            )
        cabinet_rows = (
            db.execute(
                text(
                    """
                    SELECT medicine_name, strength, quantity, expiry_date
                    FROM medicine_cabinet_items
                    WHERE subject_uid = :patient_uid
                    ORDER BY medicine_name
                    """
                ),
                {"patient_uid": link["patient_uid"]},
            ).mappings().all()
            if feature_enabled("medicine_cabinet")
            else []
        )
        current_items = [
            row for row in cabinet_rows
            if _is_unexpired(row["expiry_date"], today)
        ]
        profiles.append(
            {
                "id": link["id"],
                "name": "Linked family member",
                "city": None,
                "relationship": link["relationship_label"],
                "adherencePct": adherence_pct,
                "daysOfStockLeft": None,
                "nextRefillTotal": None,
                "cabinetItemCount": len(current_items),
                "remainingQuantity": sum(row["quantity"] or 0 for row in current_items),
                "cabinetItems": [
                    {
                        "medicine_name": row["medicine_name"],
                        "strength": row["strength"],
                        "quantity": row["quantity"],
                    }
                    for row in current_items
                ],
            }
        )
    weekly_digest = max(
        digest_candidates,
        key=lambda item: (
            2 if item["priority"] == "HIGH" else 1,
            int(item.get("consecutive_evening_gaps", 0)),
            float(item.get("percentage_point_drop", 0)),
        ),
        default=None,
    )
    if weekly_digest is not None:
        weekly_digest["disclaimer"] = (
            "This is a weekly summary of reminder-log gaps, not proof that a dose was missed "
            "or a clinical assessment."
        )
    return {"items": profiles, "weekly_digest": weekly_digest}


@router.post("/links/{link_id}/check-in-request")
def request_caregiver_check_in(
    link_id: str,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("caregiver_alerts")
    _set_user_context(db, user.uid)
    try:
        link_uuid = str(UUID(link_id))
    except ValueError as error:
        raise HTTPException(status_code=404, detail="Active caregiver link not found.") from error
    result = db.execute(
        text(
            """
            UPDATE caregiver_links
            SET check_in_requested_at = now()
            WHERE id = CAST(:link_id AS uuid)
              AND caregiver_uid = current_setting('app.user_id', true)
              AND consent_status = 'ACTIVE'
            RETURNING check_in_requested_at
            """
        ),
        {"link_id": link_uuid},
    ).mappings().first()
    if result is None:
        db.rollback()
        raise HTTPException(status_code=404, detail="Active caregiver link not found.")
    db.commit()
    return {
        "status": "RECORDED",
        "requested_at": result["check_in_requested_at"].isoformat(),
        "notification_status": "NOT_DISPATCHED",
        "message": (
            "The check-in request was recorded for this caregiver link. "
            "No pharmacist or doctor has been notified by this application."
        ),
    }
