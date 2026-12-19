from __future__ import annotations

import json
import math
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db, get_db
from app.feature_flags import (
    require_feature,
    require_synthetic_test_identity,
)
from app.models import Medicine, Store
from app.services.public_medicine_label import public_label_information
from app.services.provider_adapters import adapter_mode

router = APIRouter(tags=["market parity"])


class TeleconsultSessionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    consent_notice_version: str = Field(min_length=1, max_length=40)


def _require_consent(
    db: Session,
    subject_uid: str,
    purpose: str,
    notice_version: str,
) -> None:
    active = db.execute(
        text(
            """
            SELECT notice_version FROM customer_consents
            WHERE subject_uid = :subject_uid
              AND purpose = :purpose
              AND consented IS TRUE
              AND revoked_at IS NULL
            """
        ),
        {"subject_uid": subject_uid, "purpose": purpose},
    ).first()
    if active is None:
        raise HTTPException(status_code=403, detail=f"Active {purpose.replace('_', ' ')} consent is required.")
    if active.notice_version != notice_version:
        raise HTTPException(status_code=409, detail=f"{purpose.replace('_', ' ').capitalize()} consent notice changed; review and consent again.")


def _jan_aushadhi_prices(generic: str, strength: str | None, dosage_form: str | None) -> list[dict[str, object]]:
    filename = os.environ.get("JAN_AUSADHI_PRICE_INDEX_FILE", "").strip()
    if not filename:
        return []
    try:
        records = json.loads(Path(filename).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=503, detail="The Jan Aushadhi price index is unavailable.") from error
    if not isinstance(records, list):
        raise HTTPException(status_code=503, detail="The Jan Aushadhi price index has an invalid format.")
    matches = []
    for record in records:
        if not isinstance(record, dict):
            continue
        price = record.get("price_inr")
        if not isinstance(price, (int, float)) or isinstance(price, bool):
            continue
        try:
            price_value = float(price)
        except OverflowError:
            continue
        if (
            str(record.get("generic", "")).strip().casefold() == generic.casefold()
            and str(record.get("strength", "")).strip().casefold() == (strength or "").casefold()
            and str(record.get("dosage_form", "")).strip().casefold() == (dosage_form or "").casefold()
            and math.isfinite(price_value)
            and 0 <= price_value <= 100_000_000
        ):
            matches.append(
                {
                    "name": str(record.get("name", "Jan Aushadhi listing"))[:160],
                    "price_inr": price_value,
                    "source": "configured Jan Aushadhi price index",
                }
            )
    return matches[:20]


@router.get("/api/catalog/generic-alternatives")
def generic_alternatives(
    medicine_id: int | None = Query(default=None, gt=0),
    q: str | None = Query(default=None, min_length=1, max_length=160),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    require_feature("alternatives")
    source_query = (
        select(Medicine)
        .join(Store, Store.id == Medicine.owner_id)
        .where(
            Medicine.public_listed.is_(True),
            Store.public_storefront_enabled.is_(True),
        )
    )
    if medicine_id is not None:
        source_query = source_query.where(Medicine.id == medicine_id)
    elif q is not None:
        normalized_q = q.strip().casefold()
        source_query = source_query.where(
            func.lower(func.trim(Medicine.name)).contains(normalized_q)
            | func.lower(func.trim(Medicine.generic)).contains(normalized_q)
        ).order_by(Medicine.name.asc(), Medicine.id.asc()).limit(1)
    else:
        raise HTTPException(status_code=422, detail="Provide medicine_id or q.")
    source = db.scalar(source_query)
    if source is None:
        raise HTTPException(status_code=404, detail="Public catalog item not found.")
    source_medicine = {
        "name": source.name,
        "strength": source.strength,
        "dosage_form": source.dosage_form,
        "label_information": public_label_information(source.label_information),
    }
    generic = source.generic.strip()
    if not generic:
        return {
            "source_medicine": source_medicine,
            "alternatives": [],
            "jan_aushadhi": [],
            "message": "No verified generic ingredient is listed for this catalog item.",
        }

    alternatives = db.execute(
        select(Medicine, Store.store_name)
        .join(Store, Store.id == Medicine.owner_id)
        .where(
            Medicine.id != source.id,
            Medicine.public_listed.is_(True),
            Store.public_storefront_enabled.is_(True),
            func.lower(func.trim(Medicine.generic)) == generic.casefold(),
            func.coalesce(func.lower(func.trim(Medicine.strength)), "")
            == (source.strength or "").strip().casefold(),
            func.coalesce(func.lower(func.trim(Medicine.dosage_form)), "")
            == (source.dosage_form or "").strip().casefold(),
        )
        .order_by(Medicine.price.asc(), Medicine.name.asc())
        .limit(50)
    ).all()
    return {
        "source_medicine": source_medicine,
        "alternatives": [
            {
                "medicine_id": medicine.id,
                "name": medicine.name,
                "strength": medicine.strength,
                "dosage_form": medicine.dosage_form,
                "price_inr": str(medicine.price),
                "store_name": store_name,
            }
            for medicine, store_name in alternatives
        ],
        "jan_aushadhi": _jan_aushadhi_prices(
            generic, source.strength, source.dosage_form
        ),
        "source": "exact generic, strength, and dosage-form matches only",
        "disclaimer": "Listings are not a substitution recommendation. Confirm the exact product with a pharmacist.",
    }


@router.post(
    "/api/teleconsult/sessions",
    status_code=status.HTTP_201_CREATED,
)
def create_teleconsult_session(
    body: TeleconsultSessionInput,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("teleconsultation")
    require_synthetic_test_identity(user)
    if adapter_mode("teleconsult") != "synthetic":
        raise HTTPException(
            status_code=503,
            detail="Live teleconsultation is disabled; only synthetic sessions are supported.",
        )
    _require_consent(
        db, user.uid, "teleconsultation", body.consent_notice_version
    )
    session_id = uuid4()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    db.execute(
        text(
            """
            INSERT INTO teleconsult_sessions
                (id, subject_uid, status, consent_notice_version, expires_at)
            VALUES (:id, :subject_uid, 'synthetic_preview', :notice, :expires_at)
            """
        ),
        {
            "id": session_id,
            "subject_uid": user.uid,
            "notice": body.consent_notice_version,
            "expires_at": expires_at,
        },
    )
    db.commit()
    return {
        "session_id": str(session_id),
        "status": "synthetic_preview",
        "expires_at": expires_at.isoformat(),
        "provider_booking_created": False,
        "disclaimer": "No doctor has been booked. This synthetic session does not provide medical advice.",
    }


@router.post("/api/teleconsult/{session_id}/issue-erx")
def preview_erx(
    session_id: UUID,
    user: AuthenticatedUser = Depends(require_customer),
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("teleconsultation")
    require_synthetic_test_identity(user)
    row = db.execute(
        text(
            """
            SELECT expires_at
            FROM teleconsult_sessions
            WHERE id = :id AND subject_uid = :subject_uid
            """
        ),
        {"id": session_id, "subject_uid": user.uid},
    ).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Teleconsult session not found.")
    if row.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=410, detail="Teleconsult session has expired.")
    return {
        "session_id": str(session_id),
        "status": "synthetic_preview",
        "prescription": None,
        "valid_for_dispensing": False,
        "disclaimer": "This is not a legal e-prescription and contains no medication or dosage instructions.",
    }
