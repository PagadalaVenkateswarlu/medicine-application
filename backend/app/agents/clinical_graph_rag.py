from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_customer
from app.database import get_customer_db
from app.feature_flags import require_feature
from app.middleware.rate_limiter import distributed_rate_limit
from app.models import (
    AuditEvent,
    ClinicalKnowledgeChunk,
    CustomerConsent,
    RagChunk,
    RagSource,
)

router = APIRouter(
    prefix="/api/ai",
    tags=["cited clinical guidance"],
    dependencies=[Depends(distributed_rate_limit)],
)

ABSTAIN_RESPONSE = (
    "No verified clinical leaflet found for this query; please consult your pharmacist or doctor"
)
_VERIFIED_SOURCE_TYPES = frozenset({"indian_pharmacopoeia", "package_insert"})


class CitedGuidanceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(min_length=1, max_length=500)


def _grounded_salts(metadata: dict[str, object]) -> list[str]:
    raw_salts: list[object] = []
    for key in ("salt", "salt_name", "salts"):
        value = metadata.get(key)
        if isinstance(value, str):
            raw_salts.append(value)
        elif isinstance(value, list):
            raw_salts.extend(value)
    return list(
        dict.fromkeys(
            value.strip()
            for value in raw_salts
            if isinstance(value, str) and value.strip()
        )
    )


def _structured_flags(db: Session, salts: list[str]) -> dict[str, int]:
    if not salts:
        return {"interaction_matches": 0, "renal_rule_matches": 0, "recall_matches": 0}
    interaction_count = db.execute(
        text(
            """
            SELECT COUNT(*)
            FROM clinical_interaction_graph
            WHERE salt_a = ANY(:salts) OR salt_b = ANY(:salts)
            """
        ),
        {"salts": salts},
    ).scalar_one()
    renal_count = db.execute(
        text("SELECT COUNT(*) FROM renal_dosing_rules WHERE salt_name = ANY(:salts)"),
        {"salts": salts},
    ).scalar_one()
    recall_count = db.execute(
        text("SELECT COUNT(*) FROM cdsco_recall_registry WHERE drug_name = ANY(:salts)"),
        {"salts": salts},
    ).scalar_one()
    return {
        "interaction_matches": int(interaction_count),
        "renal_rule_matches": int(renal_count),
        "recall_matches": int(recall_count),
    }


@router.post("/cited-guidance")
def cited_guidance(
    body: CitedGuidanceInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("ai_chat")
    require_feature("rag_answers")
    consent = db.get(CustomerConsent, (user.uid, "ai_chat"))
    if consent is None or not consent.consented or consent.revoked_at is not None:
        raise HTTPException(
            status_code=403,
            detail="Active ai_chat consent is required before clinical source retrieval.",
        )

    query = body.query.strip()
    escaped = query.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    chunks = db.execute(
        select(RagChunk, RagSource)
        .join(RagSource, RagSource.id == RagChunk.source_id)
        .where(
            RagSource.verified.is_(True),
            RagSource.owner_id.is_(None),
            RagSource.source_type.in_(_VERIFIED_SOURCE_TYPES),
            RagChunk.chunk_text.ilike(f"%{escaped}%", escape="!"),
        )
        .order_by(RagSource.source_date.desc(), RagChunk.id)
        .limit(5)
    ).all()
    valid_chunks = [
        (chunk, source)
        for chunk, source in chunks
        if source.verified_date is not None
    ]

    verified_corpus = db.execute(
        select(ClinicalKnowledgeChunk)
        .where(
            ClinicalKnowledgeChunk.content_text.ilike(f"%{escaped}%", escape="!"),
            ClinicalKnowledgeChunk.source_verification_date.is_not(None),
        )
        .order_by(
            ClinicalKnowledgeChunk.source_verification_date.desc(),
            ClinicalKnowledgeChunk.id,
        )
        .limit(5)
    ).scalars().all()

    if not valid_chunks and not verified_corpus:
        result: dict[str, object] = {
            "answer": ABSTAIN_RESPONSE,
            "abstained": True,
            "citations": [],
            "requires_human_verification": True,
            "confidence_score": 0.0,
            "clinical_flags": {
                "interaction_matches": 0,
                "renal_rule_matches": 0,
                "recall_matches": 0,
            },
        }
    else:
        citations = [
            {
                "source_title": source.title,
                "section": chunk.section,
                "verified_date": source.verified_date.isoformat(),
            }
            for chunk, source in valid_chunks
        ]
        citations.extend(
            {
                "source_title": chunk.source_name,
                "section": chunk.section_type,
                "source_url": chunk.source_url,
                "verified_date": chunk.source_verification_date.isoformat(),
                "verified_by_role": chunk.verified_by_role,
            }
            for chunk in verified_corpus
        )
        salts: list[str] = []
        for chunk, _ in valid_chunks:
            salts.extend(_grounded_salts(chunk.metadata_json or {}))
        flags = _structured_flags(db, list(dict.fromkeys(salts)))
        result = {
            "answer": (
                "A verified source section matches this query. Review the cited "
                "material with your pharmacist or doctor; no diagnosis or dose "
                "recommendation is provided."
            ),
            "abstained": False,
            "citations": citations,
            "requires_human_verification": True,
            "confidence_score": 0.9 if citations else 0.0,
            "clinical_flags": flags,
            "professional_review_required": any(flags.values()),
        }

    db.add(
        AuditEvent(
            owner_id=None,
            subject_uid=user.uid,
            actor_id=user.actor_uid or user.uid,
            event_type="ai.cited_guidance",
            collection="clinical_rag",
            record_count=len(result["citations"]),
            verification_method="identity_platform",
            metadata_json={
                "query_length": len(query),
                "citation_count": len(result["citations"]),
            },
        )
    )
    db.commit()
    return result
