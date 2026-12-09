"""Small, reviewed customer-support corpus for local extractive RAG answers."""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any


SUPPORT_DOCUMENTS: tuple[dict[str, Any], ...] = (
    {
        "source_id": "help-search-v1",
        "source": "Customer help guide",
        "section": "Finding a medicine",
        "date": "2026-12-08",
        "version": "1.0",
        "text": (
            "Search by medicine name or strength, choose a city or nearby area, "
            "and compare the participating pharmacies that have listed the item. "
            "Stock and prices are supplied by each pharmacy and can change. "
            "Confirm the exact product, strength, price, and availability with the pharmacy. "
            "The application does not choose a substitute medicine."
        ),
    },
    {
        "source_id": "help-requests-v1",
        "source": "Customer help guide",
        "section": "Requests and order status",
        "date": "2026-12-08",
        "version": "1.0",
        "text": (
            "A medicine request sent to a pharmacy is not a confirmed purchase. "
            "The pharmacy must check current stock and any prescription requirement, "
            "then reply with its decision and any bill. The app does not collect payment "
            "or schedule delivery in this release. Open My requests to read the latest status."
        ),
    },
    {
        "source_id": "help-contact-v1",
        "source": "Customer help guide",
        "section": "Contacting a pharmacy",
        "date": "2026-12-08",
        "version": "1.0",
        "text": (
            "Open Message a pharmacy, choose a participating pharmacy, and send a question "
            "about listed availability or store details. A message is sent to that pharmacy; "
            "it is not a medical consultation. For diagnosis, treatment, dosage, side effects, "
            "or whether a medicine is safe for you, contact a licensed pharmacist or clinician."
        ),
    },
    {
        "source_id": "help-account-v1",
        "source": "Customer help guide",
        "section": "Account access",
        "date": "2026-12-08",
        "version": "1.0",
        "text": (
            "Use your verified email and password to sign in. Phone one-time-code sign-in is "
            "available only after a phone number has been linked to an existing account with "
            "a verified email. If you cannot access the account, use password recovery or contact support."
        ),
    },
    {
        "source_id": "help-privacy-v1",
        "source": "Customer help guide",
        "section": "Privacy and shared information",
        "date": "2026-12-08",
        "version": "1.0",
        "text": (
            "When you submit a request, the selected pharmacy receives the contact and delivery "
            "details needed to respond. Do not put symptoms, diagnoses, passwords, one-time codes, "
            "or payment card details in a pharmacy message or screenshot. Use the privacy controls "
            "in your account to review available data choices."
        ),
    },
)

_STOP_WORDS = frozenset(
    "a an and are as at be by can do for from how i in is it me my of on or the "
    "this to was what when where with you your".split()
)


def _tokens(value: str) -> list[str]:
    """Tokenize Unicode words so non-Latin queries safely abstain or can match."""
    return [
        token
        for token in re.findall(r"[^\W_]{2,}", value.casefold(), flags=re.UNICODE)
        if token not in _STOP_WORDS
    ]


def retrieve_support_documents(
    query: str,
    *,
    limit: int = 5,
    additional_documents: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Rank only approved help content and return source-backed excerpts."""
    query_tokens = _tokens(query)
    if not query_tokens:
        return []

    documents = [*SUPPORT_DOCUMENTS, *(additional_documents or [])]
    tokenized = [_tokens(str(document.get("text", ""))) for document in documents]
    document_frequency = Counter(
        token for document_tokens in tokenized for token in set(document_tokens)
    )
    ranked: list[tuple[float, dict[str, Any]]] = []
    query_counts = Counter(query_tokens)
    for document, document_tokens in zip(documents, tokenized):
        counts = Counter(document_tokens)
        score = 0.0
        for token, query_count in query_counts.items():
            frequency = counts[token]
            if not frequency:
                continue
            idf = math.log(1 + (len(documents) - document_frequency[token] + 0.5) / (document_frequency[token] + 0.5))
            score += idf * (frequency * 2.2) / (frequency + 1.2) * min(query_count, 2)
        if score > 0:
            ranked.append((score, document))
    ranked.sort(key=lambda item: item[0], reverse=True)
    if not ranked or ranked[0][0] < 0.35:
        return []
    return [
        {**document, "score": round(score, 3)}
        for score, document in ranked[:limit]
    ]
