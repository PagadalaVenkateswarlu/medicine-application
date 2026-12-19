from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db

router = APIRouter(prefix="/api/catalog", tags=["catalog alerts"])


class PriceAlertInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_id: int = Field(gt=0)
    exact_salt: str = Field(min_length=1, max_length=160)
    alert_types: list[Literal["PRICE_DROP", "STOCK_BACK"]] = Field(min_length=1, max_length=2)


@router.post("/price-alerts")
def create_price_alert(
    body: PriceAlertInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    exists = db.execute(text("SELECT 1 FROM medicines WHERE id = :medicine_id AND public_listed IS TRUE LIMIT 1"), {"medicine_id": body.medicine_id}).first()
    if not exists:
        raise HTTPException(status_code=404, detail="The selected medicine is not in a public listed catalog.")
    alert_types = list(dict.fromkeys(body.alert_types))
    db.execute(
        text("""
            INSERT INTO catalog_price_alerts (customer_uid, medicine_id, exact_salt, alert_types, enabled)
            VALUES (:customer_uid, :medicine_id, :exact_salt, CAST(:alert_types AS jsonb), true)
        """),
        {
            "customer_uid": user.uid,
            "medicine_id": body.medicine_id,
            "exact_salt": body.exact_salt.strip(),
            "alert_types": __import__("json").dumps(alert_types),
        },
    )
    db.commit()
    return {"enabled": True, "medicine_id": body.medicine_id, "alert_types": alert_types}
