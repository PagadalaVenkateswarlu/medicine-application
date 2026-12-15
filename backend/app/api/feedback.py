from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db
from app.middleware.rate_limiter import distributed_rate_limit

router = APIRouter(prefix="/api", dependencies=[Depends(distributed_rate_limit)])

EMAIL_PATTERN = re.compile(r"(?<![\w.+-])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
INDIAN_MOBILE_PATTERN = re.compile(
    r"(?:\+91[\s-]?)?[6-9]\d{9}",
)
TOPICS = Literal[
    "medicine_info",
    "stock_accuracy",
    "feature_idea",
    "ui_accessibility",
    "safety_concern",
]


class CommunityFeedbackInput(BaseModel):
    category: TOPICS
    rating: int = Field(ge=1, le=5)
    message: str = Field(min_length=8, max_length=1000)
    route_path: str = Field(min_length=1, max_length=255)
    locale: str = Field(min_length=2, max_length=16)
    app_variant: Literal["consumer_web", "consumer_mobile", "pharmacy_pos"]


def scrub_contact_details(message: str) -> str:
    scrubbed = EMAIL_PATTERN.sub("[REDACTED_EMAIL]", message)
    scrubbed = INDIAN_MOBILE_PATTERN.sub("[REDACTED_MOBILE]", scrubbed)
    return scrubbed


@router.post("/feedback")
def submit_feedback(
    payload: CommunityFeedbackInput,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    message = scrub_contact_details(payload.message)
    route_path = payload.route_path.split("?", 1)[0].split("#", 1)[0]
    if not route_path.startswith("/"):
        route_path = f"/{route_path}"
    db.execute(
        text(
            """
            INSERT INTO public.community_feedback
                (category, rating, message, route_path, locale, app_variant)
            VALUES
                (:category, :rating, :message, :route_path, :locale, :app_variant)
            """
        ),
        {
            "category": payload.category,
            "rating": payload.rating,
            "message": message,
            "route_path": route_path[:255],
            "locale": payload.locale[:16],
            "app_variant": payload.app_variant,
        },
    )
    db.commit()
    return {"recorded": True}

