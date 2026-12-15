from __future__ import annotations

import os
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_platform_admin
from app.database import get_platform_admin_db
from app.feature_flags import require_staging_synthetic_identity
from app.middleware.rate_limiter import distributed_rate_limit

router = APIRouter(
    prefix="/api/admin",
    dependencies=[Depends(distributed_rate_limit)],
)

FeedbackStatus = Literal["new", "reviewed", "planned", "resolved", "dismissed"]


class FeedbackStatusInput(BaseModel):
    status: FeedbackStatus


def require_mfa_admin(user: AuthenticatedUser) -> None:
    dev_bypass = (
        os.environ.get("APP_ENV", "").strip().casefold() == "development"
        and os.environ.get("DEV_AUTH_BYPASS", "").strip().casefold() == "true"
    )
    if dev_bypass:
        raise HTTPException(status_code=403, detail="Development auth bypass sessions are not allowed for admin triage.")
    require_staging_synthetic_identity(user)
    if user.role != "platform_admin":
        raise HTTPException(status_code=403, detail="Platform administrator access is required.")
    if not user.mfa_verified:
        raise HTTPException(status_code=403, detail="Platform-admin MFA is required.")


@router.get("/feedback")
def list_feedback(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
    limit: int = 100,
) -> dict[str, object]:
    require_mfa_admin(user)
    bounded_limit = max(1, min(limit, 100))
    rows = db.execute(
        text(
            """
            SELECT id, category, rating, message, route_path, locale,
                   app_variant, triage_status, triage_updated_at, created_at
            FROM public.community_feedback
            ORDER BY created_at DESC
            LIMIT :limit
            """
        ),
        {"limit": bounded_limit},
    ).mappings().all()
    return {"items": [dict(row) for row in rows]}


@router.patch("/feedback/{feedback_id}")
def update_feedback_status(
    feedback_id: int,
    body: FeedbackStatusInput,
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, object]:
    require_mfa_admin(user)
    row = db.execute(
        text(
            """
            UPDATE public.community_feedback
            SET triage_status = :status,
                triage_updated_at = now()
            WHERE id = :feedback_id
            RETURNING id, category, rating, message, route_path, locale,
                      app_variant, triage_status, triage_updated_at, created_at
            """
        ),
        {"feedback_id": feedback_id, "status": body.status},
    ).mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="Feedback record not found.")
    db.commit()
    return dict(row)
