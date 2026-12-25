"""Authenticated FastAPI service for the GCP/PostgreSQL deployment."""

from __future__ import annotations

import os
import re
import asyncio
import hashlib
import html
import json
import logging
import base64
import math
import secrets
import shutil
import subprocess
import urllib.error
import urllib.request
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from difflib import SequenceMatcher
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import quote, urlsplit
from uuid import uuid4

import firebase_admin.auth as firebase_admin_auth
from firebase_admin.exceptions import FirebaseError
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from cryptography.fernet import InvalidToken
from google.api_core.exceptions import GoogleAPICallError
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, get_current_user, get_customer_activation_user, get_identity_platform_app, get_optional_verified_user, get_verified_user, require_customer, require_owner, require_platform_admin
from app.database import get_customer_db, get_db, get_platform_admin_db, get_tenant_db
from app.whatsapp import send_order_update as _send_whatsapp_order_update
from app.AI.Agentic.insights_agent import build_insights
from app.claude_ai import (
    ClaudeGatewayError,
    ClaudeRateLimitExceeded,
    is_emergency_query,
    match_catalog_ids_with_claude,
)
from app.models import (
    AuditEvent,
    Customer,
    CustomerAuditEvent,
    CustomerConsent,
    Medicine,
    MedicationReminder,
    MedicationDoseLog,
    MedicalReport,
    ReportPage,
    ReportSection,
    ReportTest,
    FamilyProfile,
    HealthReading,
    MedicineCabinetItem,
    MedicineCabinetPhoto,
    ClinicVerificationApplication,
    ClinicVerificationAuditEvent,
    MedicineRecall,
    MedicineRecallAuditEvent,
    EmergencyCard,
    StoreOwnerInsight,
    OptionalExtraRequest,
    AgentRun,
    AgentWorkflow,
    AgentToolAudit,
    AIChatHistory,
    RagSource,
    RagChunk,
    AgentMetric,
    AgentKillSwitch,
    OnlineOrder,
    PrescriptionScan,
    PrivacySettings,
    PrivacyRequestLog,
    Purchase,
    Sale,
    StaffInvitation,
    Store,
    StoreChatMessage,
    WorkspaceCollection,
)
from app.prescription_encryption import (
    PrescriptionEncryptionError,
    decrypt_bytes,
    decrypt_json,
    encrypt_bytes,
    encrypt_json,
    validate_keyring,
)
from app.prescription_extract import (
    PrescriptionExtractError,
    extract_prescription_image,
)
from app.report_ai import (
    ReportAIError,
    explain_report,
    extract_report,
)
from app.medicine_images import (
    MAX_PRODUCT_IMAGE_BYTES,
    PRODUCT_IMAGE_TYPES,
    ProductImageStorageError,
    ProductImageValidationError,
    delete_product_image,
    normalize_product_image,
    public_product_image_url,
    save_product_image,
)
from app.agent_platform import (
    AgentPlatformError,
    IMPLEMENTED_MCP_TOOLS,
    MCP_SERVERS,
    TOOLS,
    consume_action_limit,
    consume_spend_limit,
    new_trace,
    route_request,
    sanitize_audit_payload,
)
from app.permissions import DEFAULT_STAFF_PERMISSIONS, STAFF_PERMISSION_KEYS
from app.core.kms_crypto import field_encryptor
from app.jobs.cdsco_sync import evaluate_checkout_safety as evaluate_checkout_safety_sync
from app.services.public_medicine_label import public_label_information as _public_label_information
from app.api import payments as payments_api
from app.api import caregiver as caregiver_api
from app.api import longitudinal_health, pharmacist_copilot, pharmacovigilance, voice_assistant
from app.api import anti_counterfeit, dose_scheduler, home_vitals, insurance_claims
from app.api import whatsapp_webhook
from app.api import abdm_and_labs, clinic_pad, erp_sync, generics_and_teleconsult, store_analytics
from app.api import logistics as logistics_api
from app.api import orders_and_shipments
from app.api import privacy_and_push, vision_scanner
from app.api import store_compliance_audit
from app.api import store_owner_reports, store_pos, store_purchases, system_readiness
from app.api import fde_onboarding
from app.api import clinical_care
from app.api import feedback
from app.api import catalog_alerts
from app.api import admin_feedback
from app.agents.orchestrator import router as agents_router
from app.agents.clinical_graph_rag import router as clinical_graph_rag_router
from app.mcp.server import router as mcp_router
from app.middleware.rate_limiter import (
    consume_ai_daily_quota,
    distributed_rate_limit,
)
from app.middleware.observability import request_logging_middleware
from app.services.provider_adapters import ProviderUnavailable
from app.services.push_notifications import send_customer_notification
from app.ai_safety import evaluate_lifestyle_interactions, schedule_x_blocks_online_order

logger = logging.getLogger(__name__)
from app.feature_flags import (
    feature_flags,
    require_feature,
    require_synthetic_test_identity,
    require_staging_synthetic_identity,
    synthetic_test_environment,
)
from app.medicine_safety import (
    SafetyPolicy,
    cabinet_expiry_reminder,
    cabinet_expiry_status,
    evaluate_medicine_safety,
    normalize_expiry_date,
    safety_policy_from_environment,
)
from app.p1_safety import (
    evaluate_batch,
    evaluate_dispatch,
    evaluate_mrp,
    evaluate_prescription,
    evaluate_remaining_quantity,
    evaluate_schedule,
    evaluate_store_license,
)
from app.p1_governance import (
    breach_timer_decision,
    erasure_plan,
    grievance_timer_decision,
    guardian_consent_decision,
    latest_purpose_consent,
    otp_abuse_decision,
    payment_credential_check,
    registered_notification_template_decision,
    step_up_decision,
    verify_audit_chain,
)
from app.p2_safety import (
    adherence_reminder_decision,
    caregiver_alert_decision,
    chronic_refill_decision,
    cold_chain_decision,
    consult_or_lab_consent_decision,
    substitution_comparison_decision,
    teleconsult_drug_list_decision,
    urgent_order_decision,
)
from app.p3_governance import (
    abha_consent_decision,
    model_governance_decision,
    partner_distribution_decision,
    supply_planning_decision,
    trust_signal_decision,
)
from app.rag_support import retrieve_support_documents
from app.vertex_ai import (
    VertexAIError,
    match_catalog_ids,
    retrieve_catalog_candidates,
)

APP_ENV = os.environ.get("APP_ENV", "production").lower()
VERIFIED_PUBLIC_STORE_IDS = frozenset(
    value.strip()
    for value in os.environ.get("VERIFIED_PUBLIC_STORE_IDS", "").split(",")
    if value.strip()
)
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
if APP_ENV == "development":
    ALLOWED_ORIGINS.extend(
        ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

app = FastAPI(
    title="Venkateswara Medical Store API",
    version="1.0.0",
    docs_url="/docs" if APP_ENV == "development" else None,
    redoc_url=None,
    openapi_url="/openapi.json" if APP_ENV == "development" else None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)
app.middleware("http")(request_logging_middleware)
app.include_router(payments_api.router)
app.include_router(caregiver_api.router)
app.include_router(whatsapp_webhook.router)
app.include_router(vision_scanner.router)
app.include_router(generics_and_teleconsult.router)
app.include_router(logistics_api.router)
app.include_router(erp_sync.router)
app.include_router(abdm_and_labs.router)
app.include_router(clinic_pad.router)
app.include_router(privacy_and_push.router)
app.include_router(store_analytics.router)
app.include_router(orders_and_shipments.router)
app.include_router(voice_assistant.router)
app.include_router(longitudinal_health.router)
app.include_router(pharmacovigilance.router)
app.include_router(pharmacist_copilot.router)
app.include_router(insurance_claims.router)
app.include_router(dose_scheduler.router)
app.include_router(anti_counterfeit.router)
app.include_router(home_vitals.router)
app.include_router(store_compliance_audit.router)
app.include_router(store_owner_reports.router)
app.include_router(store_pos.router)
app.include_router(store_purchases.router)
app.include_router(system_readiness.router)
app.include_router(catalog_alerts.router)
app.include_router(mcp_router)
app.include_router(agents_router)
app.include_router(clinical_graph_rag_router)
app.include_router(fde_onboarding.router)
app.include_router(clinical_care.router)
app.include_router(feedback.router)
app.include_router(admin_feedback.router)


@app.middleware("http")
async def distributed_security_and_rate_limit(request: Request, call_next: Any) -> Response:
    path = request.url.path
    if (
        path not in ("/healthz", "/readyz")
        and not path.startswith("/api/webhooks/")
        and (
            request.method in {"POST", "PUT", "PATCH", "DELETE"}
            or path.startswith("/api/ai/")
            or path.startswith("/api/vision/")
            or path.startswith("/api/voice/")
            or path.startswith("/api/mcp/")
            or path.startswith("/mcp/")
        )
    ):
        limit = 30
        if (
            path.startswith("/api/ai/")
            or path.startswith("/api/vision/")
            or path.startswith("/api/voice/")
            or path.startswith("/api/mcp/")
            or path.startswith("/mcp/")
        ):
            limit = 10
        elif request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            limit = 30
        try:
            content_length = int(request.headers.get("content-length", "0") or "0")
        except ValueError:
            content_length = 0
        estimated_tokens = max(1, min(10000, content_length // 4))
        await consume_ai_daily_quota(
            request,
            estimated_tokens=estimated_tokens,
        )
        await distributed_rate_limit(request, limit=limit, window_seconds=60)
    return await call_next(request)


def _public_storefront_is_available(store: Store | None) -> bool:
    """Hide production storefronts until an operator independently verifies them."""
    if store is None or not store.public_storefront_enabled:
        return False
    if APP_ENV != "production":
        return True
    return store.id in VERIFIED_PUBLIC_STORE_IDS


@app.middleware("http")
async def disable_api_response_caching(request: Request, call_next: Any) -> Response:
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Pragma"] = "no-cache"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(self), display-capture=(self)"
        )
    return response


CollectionName = Literal["notes", "notifications", "online_orders"]
FORBIDDEN_COLLECTION_FIELDS = {
    "customer",
    "phone",
    "email",
    "customeremail",
    "customerphone",
    "address",
    "dateofbirth",
    "patient",
    "diagnosis",
    "prescription",
    "clinicalnotes",
    "reason",
}


class WorkspaceCollectionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    payload: list[dict[str, Any]] = Field(max_length=10000)


class MedicineLabelInformationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    uses: str = Field(min_length=1, max_length=3000)
    precautions: str = Field(min_length=1, max_length=3000)
    side_effects: str = Field(min_length=1, max_length=3000)
    source_title: str = Field(min_length=1, max_length=200)
    source_url: str = Field(min_length=1, max_length=2048)
    reviewer_name: str = Field(min_length=1, max_length=120)
    pharmacist_review_confirmed: bool = False

    @field_validator("uses", "precautions", "side_effects", "source_title", "reviewer_name")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value

    @field_validator("source_url")
    @classmethod
    def require_https_source(cls, value: str) -> str:
        value = value.strip()
        parsed = urlsplit(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Use a secure HTTPS link to the official manufacturer package insert.")
        return value

    @model_validator(mode="after")
    def require_pharmacist_review(self) -> "MedicineLabelInformationInput":
        if not self.pharmacist_review_confirmed:
            raise ValueError("A responsible pharmacist must review this information before it can be saved.")
        return self


class MedicineInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=160)
    generic: str = Field(default="", max_length=160)
    brand: str = Field(default="", max_length=120)
    strength: str | None = Field(default=None, max_length=80)
    dosage_form: str | None = Field(default=None, max_length=80)
    route: str | None = Field(default=None, max_length=80)
    storage_type: Literal["AMBIENT", "COLD_CHAIN"] | None = None
    company: str = Field(default="", max_length=160)
    category: str = Field(default="Other", max_length=80)
    stock: int = Field(default=0, ge=0, le=1_000_000)
    price: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)
    sales: int = Field(default=0, ge=0, le=1_000_000_000)
    expiry: str | None = Field(default=None, max_length=32)
    batch_number: str | None = Field(default=None, max_length=100)
    batch_expiry_date: date | None = None
    icon: str = Field(default="pill", max_length=32)
    tone: str = Field(default="mint", max_length=32)
    public_listed: bool = False
    prescription_required: bool = False
    label_information: MedicineLabelInformationInput | None = None

    @field_validator("batch_number")
    @classmethod
    def strip_batch_number(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().upper()
        return normalized or None

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Medicine name cannot be blank.")
        return value


class TransactionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["sale", "purchase"]
    medicineId: int
    quantity: int = Field(gt=0, le=100_000)
    unitPrice: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    customer: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=32)
    customerConsent: bool = False
    pharmacistReviewCompleted: bool = False
    gst_slab: Decimal | None = Field(default=None, ge=0, le=100, max_digits=5, decimal_places=2)
    batch_number: str | None = Field(default=None, max_length=100)
    batch_expiry_date: date | None = None

    @field_validator("gst_slab")
    @classmethod
    def validate_gst_slab(cls, value: Decimal | None) -> Decimal | None:
        if value is not None and value not in {
            Decimal("5"),
            Decimal("12"),
            Decimal("18"),
        }:
            raise ValueError("GST slab must be 5, 12, or 18 percent.")
        return value


class PrivacySettingsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    customer_retention_months: int = Field(default=24, ge=1, le=120)
    transaction_retention_months: int | None = Field(default=None, ge=1, le=1200)
    privacy_contact_email: str | None = Field(default=None, max_length=254)

    @field_validator("privacy_contact_email")
    @classmethod
    def validate_privacy_contact(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid privacy contact email address.")
        return value


class CustomerRequestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=32)
    verification_method: Literal["in_person", "callback_to_on_file", "other"]
    identity_verified: Literal[True]


class CustomerActivationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)

    @field_validator("first_name", "last_name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter both your first and last name.")
        return value


class StaffInvitationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)
    permissions: list[Literal["inventory", "sales"]] = Field(
        default_factory=lambda: list(DEFAULT_STAFF_PERMISSIONS),
        max_length=len(STAFF_PERMISSION_KEYS),
    )

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid staff email address.")
        return value

    @field_validator("permissions")
    @classmethod
    def normalize_permissions(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("Staff permissions must not contain duplicates.")
        return [permission for permission in DEFAULT_STAFF_PERMISSIONS if permission in value]


class StaffPermissionsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    permissions: list[Literal["inventory", "sales"]] = Field(
        max_length=len(STAFF_PERMISSION_KEYS)
    )

    @field_validator("permissions")
    @classmethod
    def normalize_permissions(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("Staff permissions must not contain duplicates.")
        return [permission for permission in DEFAULT_STAFF_PERMISSIONS if permission in value]


class StaffInvitationAcceptance(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=32, max_length=128)


class StorefrontSettingsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool
    store_name: str = Field(min_length=1, max_length=120)
    store_address: str = Field(min_length=8, max_length=600)
    region: str = Field(min_length=2, max_length=120)
    postal_code: str = Field(min_length=6, max_length=6)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    contact_phone: str = Field(min_length=7, max_length=32)
    contact_email: str = Field(min_length=3, max_length=254)
    notification_email: str | None = Field(default=None, max_length=254)

    @model_validator(mode="after")
    def validate_store_coordinates(self) -> "StorefrontSettingsInput":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Enter both shop coordinates or leave both blank.")
        return self

    @field_validator("store_name", "store_address", "region", "contact_phone", "contact_email")
    @classmethod
    def strip_profile_fields(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Shop profile fields cannot be blank.")
        return value

    @field_validator("postal_code")
    @classmethod
    def validate_postal_code(cls, value: str) -> str:
        value = value.strip()
        if not re.fullmatch(r"[1-9][0-9]{5}", value):
            raise ValueError("Enter a valid six-digit Indian PIN code.")
        return value

    @field_validator("contact_email", "notification_email")
    @classmethod
    def validate_notification_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        value = value.strip().casefold()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid order notification email address.")
        return value


class SourcingOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    region: str = Field(min_length=2, max_length=120)
    region_postal_code: str | None = Field(default=None, min_length=6, max_length=6)
    customer_name: str = Field(min_length=1, max_length=100)
    customer_phone: str = Field(min_length=7, max_length=32)
    delivery_address: str = Field(min_length=8, max_length=600)
    medicine_name: str = Field(min_length=1, max_length=160)
    quantity: int = Field(ge=1, le=20)
    screenshot_data: str = Field(min_length=40, max_length=2_800_000)
    privacy_notice_accepted: Literal[True]

    @field_validator("customer_name", "customer_phone", "delivery_address", "medicine_name", "region")
    @classmethod
    def strip_sourcing_fields(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value

    @field_validator("region_postal_code")
    @classmethod
    def validate_region_postal_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not re.fullmatch(r"[1-9][0-9]{5}", value):
            raise ValueError("Enter a valid six-digit Indian PIN code.")
        return value

    @field_validator("screenshot_data")
    @classmethod
    def validate_screenshot_data(cls, value: str) -> str:
        match = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})", value)
        if not match:
            raise ValueError("Attach a PNG, JPEG, or WebP screenshot.")
        try:
            image = base64.b64decode(match.group(2), validate=True)
        except ValueError as error:
            raise ValueError("The screenshot could not be decoded.") from error
        if not image or len(image) > 2_000_000:
            raise ValueError("Screenshots must be smaller than 2 MB.")
        image_signatures = {
            "png": image.startswith(b"\x89PNG\r\n\x1a\n"),
            "jpeg": image.startswith(b"\xff\xd8\xff"),
            "webp": len(image) >= 12 and image[:4] == b"RIFF" and image[8:12] == b"WEBP",
        }
        if not image_signatures[match.group(1)]:
            raise ValueError("The screenshot file does not match its image format.")
        return value


class PrescriptionScanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    image_data: str = Field(min_length=40, max_length=2_800_000)

    @field_validator("image_data")
    @classmethod
    def validate_image_data(cls, value: str) -> str:
        match = re.fullmatch(
            r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})", value
        )
        if not match:
            raise ValueError("Attach a PNG, JPEG, or WebP prescription photo.")
        try:
            image = base64.b64decode(match.group(2), validate=True)
        except ValueError as error:
            raise ValueError("The prescription photo could not be decoded.") from error
        if not image or len(image) > 2_000_000:
            raise ValueError("Prescription photos must be smaller than 2 MB.")
        signatures = {
            "png": image.startswith(b"\x89PNG\r\n\x1a\n"),
            "jpeg": image.startswith(b"\xff\xd8\xff"),
            "webp": len(image) >= 12 and image[:4] == b"RIFF" and image[8:12] == b"WEBP",
        }
        if not signatures[match.group(1)]:
            raise ValueError("The photo does not match its image format.")
        return value


class OrderLineInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=20)
    requested_days_supply: Literal[90] | None = None
    refill_reminder_days_before: Literal[5] | None = None

    @model_validator(mode="after")
    def validate_refill_reminder(self) -> "OrderLineInput":
        if self.refill_reminder_days_before is not None and self.requested_days_supply != 90:
            raise ValueError("A five-day refill reminder can only accompany a 90-day pack review request.")
        return self


class PublicOrderInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    region: str = Field(min_length=2, max_length=120)
    region_postal_code: str | None = Field(default=None, min_length=6, max_length=6)
    customer_name: str = Field(min_length=1, max_length=100)
    customer_phone: str = Field(min_length=7, max_length=32)
    delivery_address: str | None = Field(default=None, max_length=600)
    fulfillment_preference: Literal["home_delivery", "store_pickup"] = "home_delivery"
    requested_fulfillment_window: str | None = Field(default=None, max_length=120)
    cold_chain_handling_acknowledged: bool = False
    privacy_notice_accepted: Literal[True]
    items: list[OrderLineInput] = Field(min_length=1, max_length=20)
    prescription_scan_id: int | None = Field(default=None, gt=0)
    family_profile_id: int | None = Field(default=None, gt=0)

    @field_validator("customer_name", "customer_phone", "region")
    @classmethod
    def strip_order_fields(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be blank.")
        return value

    @field_validator("delivery_address")
    @classmethod
    def strip_delivery_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("requested_fulfillment_window")
    @classmethod
    def strip_delivery_window(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def validate_fulfillment_preference(self) -> "PublicOrderInput":
        if self.fulfillment_preference == "home_delivery":
            if not self.delivery_address or len(self.delivery_address) < 8:
                raise ValueError("A delivery address of at least 8 characters is required for home delivery.")
        elif self.delivery_address is not None:
            raise ValueError("Do not provide a delivery address for counter pickup.")
        return self

    @field_validator("region_postal_code")
    @classmethod
    def validate_region_postal_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not re.fullmatch(r"[1-9][0-9]{5}", value):
            raise ValueError("Enter a valid six-digit Indian PIN code.")
        return value


class PrescriptionOrderEditInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[OrderLineInput] = Field(min_length=1, max_length=20)


class PrescriptionReviewDecisionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approve", "edit", "reject"]
    extracted_medicines: list[dict[str, Any]] | None = Field(default=None, max_length=20)


class OrderBillLineInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=160)
    quantity: int = Field(gt=0, le=20)
    unit_price: Decimal = Field(gt=0, max_digits=10, decimal_places=2)

    @field_validator("name")
    @classmethod
    def strip_bill_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Bill item names cannot be blank.")
        return value


class OrderStatusInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["reviewing", "confirmed", "declined", "completed"]
    bill_lines: list[OrderBillLineInput] | None = Field(default=None, max_length=20)
    delivery_fee: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    tax_amount: Decimal = Field(default=Decimal("0"), ge=0, max_digits=10, decimal_places=2)
    payment_details: str = Field(default="", max_length=1000)
    pharmacist_review_completed: bool = False


class PharmacistApprovalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pharmacist_name: str = Field(min_length=2, max_length=120)
    state_council_registration: str = Field(min_length=4, max_length=80)
    clinical_rationale: str = Field(min_length=10, max_length=2000)


class CustomerChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    thread_id: str | None = Field(default=None, max_length=36)
    body: str = Field(min_length=1, max_length=1000)
    ai_assist: bool = False

    @field_validator("body")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank.")
        return value


class AIChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    message: str = Field(min_length=1, max_length=500)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank.")
        return value


class MedicationReminderInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    store_id: str = Field(min_length=1, max_length=128)
    medicine_id: int = Field(gt=0)
    period: Literal["morning", "afternoon", "night"]
    scheduled_time: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    quantity_remaining: int = Field(ge=0, le=100000)


class MedicationDoseInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    taken: Literal[True]


class ReportCaptureInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    file_data: str = Field(min_length=40, max_length=12_000_000)
    consent_notice_version: str = Field(min_length=1, max_length=40)


class ConfirmedReportTestInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    section_name: str | None = Field(default=None, max_length=160)
    name: str | None = Field(default=None, max_length=160)
    value: str | None = Field(default=None, max_length=80)
    unit: str | None = Field(default=None, max_length=40)
    reference_range: str | None = Field(default=None, max_length=160)
    confidence: float = Field(default=0, ge=0, le=1)


class ReportConfirmInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    file_data: str = Field(min_length=40, max_length=12_000_000)
    report_date: str | None = Field(default=None, max_length=32)
    lab_name: str | None = Field(default=None, max_length=160)
    report_type: str | None = Field(default=None, max_length=160)
    patient_name: str | None = Field(default=None, max_length=160)
    tests: list[ConfirmedReportTestInput] = Field(min_length=1, max_length=100)
    consent_confirmed: Literal[True]


class InteractionCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    medicine_ids: list[int] = Field(min_length=2, max_length=10)


class LiveInteractionCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_names: list[str] = Field(min_length=2, max_length=6)
    lifestyle_factors: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("medicine_names")
    @classmethod
    def validate_medicine_names(cls, values):
        cleaned = [unicodedata.normalize("NFKC", value).strip() for value in values]
        if any(not value or len(value) > 160 for value in cleaned):
            raise ValueError("Each medicine or salt must be 1-160 characters.")
        if len(set(value.casefold() for value in cleaned)) != len(cleaned):
            raise ValueError("Add each medicine or salt once.")
        return cleaned

    @field_validator("lifestyle_factors")
    @classmethod
    def validate_lifestyle_factors(cls, values):
        allowed = {"Alcohol", "Caffeine / dairy", "Driving", "Pregnancy / breastfeeding", "Kidney / eGFR"}
        unknown = set(values) - allowed
        if unknown:
            raise ValueError("Unsupported lifestyle factor.")
        return list(dict.fromkeys(values))


class SafetyInteractionCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_ids: list[int] = Field(default_factory=list, max_length=6)
    salts: list[str] = Field(default_factory=list, max_length=6)
    patient_egfr: float | None = Field(default=None, ge=0, le=250)
    is_pregnant: bool = False


class SymptomCheckInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(default="", max_length=500)
    answers: dict[str, str] = Field(default_factory=dict, max_length=20)


class FamilyProfileInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=100)
    allergies: list[str] = Field(default_factory=list, max_length=50)
    conditions: list[str] = Field(default_factory=list, max_length=50)
    current_medicines: list[str] = Field(default_factory=list, max_length=50)
    relationship: Literal["self", "parent", "spouse", "child", "other"] = "other"
    age_years: int | None = Field(default=None, ge=0, le=130)
    biological_sex: str | None = Field(default=None, max_length=24)
    chronic_flags: dict[str, Any] = Field(default_factory=dict, max_length=50)


class HealthReadingInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reading_type: Literal["blood_sugar", "blood_pressure", "weight"]
    value: dict[str, Any] = Field(max_length=20)
    recorded_at: datetime


class CabinetItemInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_name: str = Field(min_length=1, max_length=160)
    strength: str | None = Field(default=None, max_length=80)
    expiry_date: str = Field(min_length=7, max_length=10)
    quantity: int | None = Field(default=None, ge=1, le=500)
    pack_condition: Literal["sealed", "opened"] | None = None
    storage_type: Literal["ambient", "refrigerated"] | None = None
    batch_number: str | None = Field(default=None, max_length=80)
    is_controlled: bool | None = None
    is_injectable: bool | None = None
    prescription_required: bool | None = None
    family_profile_id: int | None = Field(default=None, gt=0)
    normalized_salts: list[dict[str, Any]] = Field(default_factory=list, max_length=50)
    daily_dosage_units: float | None = Field(default=None, gt=0, le=10000)
    initial_units_count: int | None = Field(default=None, ge=0, le=100000)
    estimated_depletion_date: date | None = None
    taper_schedule_json: dict[str, Any] | None = Field(default=None, max_length=100)
    source_type: Literal["manual", "store_order", "rx_ocr", "discharge_summary", "abdm_record"] = "manual"

    @field_validator("medicine_name", "strength", "batch_number")
    @classmethod
    def strip_cabinet_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("medicine_name")
    @classmethod
    def require_medicine_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Enter a medicine name.")
        return value

    @field_validator("expiry_date")
    @classmethod
    def normalize_expiry_date(cls, value: str) -> str:
        return normalize_expiry_date(value)


class MedicineRecallInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    country_code: str = Field(default="IN", min_length=2, max_length=2)
    medicine_name: str = Field(min_length=1, max_length=160)
    manufacturer: str | None = Field(default=None, max_length=120)
    batch_number: str | None = Field(default=None, max_length=80)
    recall_reason: str = Field(min_length=1, max_length=500)
    source_title: str = Field(min_length=1, max_length=180)
    source_url: str = Field(min_length=12, max_length=2048)
    effective_date: date | None = None

    @field_validator("country_code", mode="before")
    @classmethod
    def normalize_country_code(cls, value: str) -> str:
        if not isinstance(value, str):
            raise ValueError("Enter a two-letter country code.")
        normalized = value.strip().upper()
        if not re.fullmatch(r"[A-Z]{2}", normalized):
            raise ValueError("Enter a two-letter country code.")
        return normalized

    @field_validator("medicine_name", "manufacturer", "batch_number", "recall_reason", "source_title")
    @classmethod
    def trim_recall_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("medicine_name", "recall_reason", "source_title")
    @classmethod
    def require_recall_text(cls, value: str) -> str:
        if not value:
            raise ValueError("This field cannot be blank.")
        return value

    @field_validator("source_url")
    @classmethod
    def require_https_recall_source(cls, value: str) -> str:
        value = value.strip()
        parsed = urlsplit(value)
        try:
            _ = parsed.port
        except ValueError as error:
            raise ValueError("Recall source URL is invalid.") from error
        if (
            parsed.scheme != "https"
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or any(character.isspace() or ord(character) < 32 for character in value)
        ):
            raise ValueError("Recall source must be an HTTPS URL without embedded credentials.")
        return value


class MedicineRecallStatusInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    is_active: bool


class ClinicVerificationApplicationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    business_type: Literal["clinic", "pharmacy"]
    legal_name: str = Field(min_length=1, max_length=160)
    license_number: str = Field(min_length=1, max_length=80)
    license_expires_on: date
    document_media_type: Literal["application/pdf", "image/jpeg", "image/png"]
    document_size_bytes: int = Field(ge=1, le=10 * 1024 * 1024)

    @field_validator("legal_name", "license_number")
    @classmethod
    def normalize_verification_text(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("This field cannot be blank.")
        return normalized


class ClinicVerificationReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["mock_approved", "mock_rejected"]
    review_note: str | None = Field(default=None, max_length=500)

    @field_validator("review_note")
    @classmethod
    def normalize_review_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip()
        return normalized or None

    @model_validator(mode="after")
    def require_rejection_reason(self) -> "ClinicVerificationReviewInput":
        if self.status == "mock_rejected" and not self.review_note:
            raise ValueError("A reason is required when rejecting an application.")
        return self


class P1SafetyEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule: Literal[
        "schedule",
        "prescription",
        "remaining_quantity",
        "mrp",
        "dispatch",
        "store_license",
        "batch",
    ]
    payload: dict[str, Any] = Field(default_factory=dict, max_length=100)


class P1GovernanceEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule: Literal[
        "latest_consent",
        "guardian_consent",
        "step_up",
        "otp_abuse",
        "audit_chain",
        "erasure",
        "grievance",
        "breach",
        "notification_template",
        "payment_credentials",
    ]
    payload: dict[str, Any] = Field(default_factory=dict, max_length=100)


class P2SafetyEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule: Literal[
        "substitution",
        "consult_lab_consent",
        "teleconsult_drug_list",
        "chronic_refill",
        "caregiver_alert",
        "urgent_order",
        "cold_chain",
        "adherence_reminder",
    ]
    payload: dict[str, Any] = Field(default_factory=dict, max_length=100)


class P3GovernanceEvaluationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rule: Literal[
        "supply_planning",
        "trust_signal",
        "abha_consent",
        "model_governance",
        "partner_distribution",
    ]
    payload: dict[str, Any] = Field(default_factory=dict, max_length=100)


class EmergencyCardInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fields: dict[str, str] = Field(max_length=20)
    visible_fields: list[str] = Field(default_factory=lambda: ["allergies", "emergency_contact"], max_length=20)


class AlternativeSearchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    medicine_id: int = Field(gt=0)
    store_id: str = Field(min_length=1, max_length=128)


class OptionalExtraInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    extra_type: str = Field(min_length=1, max_length=64)
    payload: dict[str, Any] = Field(max_length=100)


class ProviderWorkflowInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    kind: Literal[
        "teleconsultation",
        "lab_request",
        "health_record",
        "payment_request",
        "subscription",
        "delivery_tracking",
        "compliance",
    ]
    provider: str = Field(default="", max_length=64)
    reference: str = Field(default="", max_length=128)
    payload: dict[str, Any] = Field(default_factory=dict, max_length=100)


class AgentRunInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str = Field(min_length=1, max_length=64)
    message: str = Field(min_length=1, max_length=1000)


class WorkflowApprovalInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    approve: Literal[True]


class MCPToolCallInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool: str = Field(min_length=1, max_length=64)
    arguments: dict[str, Any] = Field(default_factory=dict, max_length=100)


class RagQueryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(min_length=1, max_length=500)


class AvailabilityQueryInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    store_id: str = Field(min_length=1, max_length=128)
    medicine_id: int = Field(gt=0)


class RecoveryActionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    order_id: int = Field(gt=0)
    action: Literal["change_slot", "collect", "cancel_refund"]


class MetricInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    agent_name: str = Field(min_length=1, max_length=64)
    metric_name: str = Field(min_length=1, max_length=64)
    metric_value: float


class CustomerConsentInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    purpose: Literal[
        "ai_chat",
        "prescription_scan",
        "medication_reminders",
        "medical_reports",
        "interaction_checker",
        "symptom_check",
        "family_profiles",
        "medicine_box_scan",
        "alternatives",
        "health_tracker",
        "care_access",
        "user_friendly_polish",
        "claude_catalog_match",
        "medicine_cabinet",
        "medicine_cabinet_photo",
        "teleconsultation",
        "lab_requests",
        "health_records",
        "payments",
        "subscriptions",
        "delivery_tracking",
        "compliance_workflows",
        "whatsapp_order_updates",
        "vision_scanner",
        "abdm_health_vault",
        "lab_booking",
        "push_notifications",
        "clinic_pad",
    ]
    granted: bool
    notice_version: str = Field(min_length=1, max_length=40)


class NearbyCatalogSearchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(default="", max_length=100)
    category: str = Field(default="", max_length=80)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    ai_assist: bool = False

    @field_validator("query", "category")
    @classmethod
    def strip_nearby_query(cls, value: str) -> str:
        return value.strip()


class PublicCatalogSearchInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(default="", max_length=100)
    region: str = Field(default="", max_length=120)
    postal_code: str = Field(default="", max_length=6)
    category: str = Field(default="", max_length=80)
    ai_assist: bool = False

    @field_validator("query", "region", "postal_code", "category", mode="before")
    @classmethod
    def strip_search_fields(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value


class PublicCatalogCategoriesInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    region: str = Field(default="", max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("region", mode="before")
    @classmethod
    def strip_region(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def require_search_location(self) -> "PublicCatalogCategoriesInput":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Choose a complete map location.")
        if self.latitude is None and len(self.region) < 2:
            raise ValueError("Choose a city, locality, or nearby map location first.")
        return self


class PublicMedicineSuggestionsInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(min_length=2, max_length=100)
    region: str = Field(default="", max_length=120)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    @field_validator("query", "region", mode="before")
    @classmethod
    def strip_suggestion_fields(cls, value: Any) -> Any:
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def require_search_location(self) -> "PublicMedicineSuggestionsInput":
        if sum(character.isalnum() for character in self.query) < 2:
            raise ValueError("Enter at least two letters or numbers.")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Choose a complete map location.")
        if self.latitude is None and len(self.region) < 2:
            raise ValueError("Choose a city, locality, or nearby map location first.")
        return self


class OwnerChatReplyInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str = Field(min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank.")
        return value


def _reject_sensitive_workspace_fields(payload: list[dict[str, Any]]) -> None:
    def visit(value: Any) -> bool:
        if isinstance(value, dict):
            return any(
                str(key).replace("_", "").casefold() in FORBIDDEN_COLLECTION_FIELDS
                or visit(child)
                for key, child in value.items()
            )
        if isinstance(value, list):
            return any(visit(child) for child in value)
        return False

    if visit(payload):
        raise HTTPException(
            status_code=422,
            detail="Customer or health-related information is not allowed in this collection.",
        )


def _send_staff_invitation(email: str, token: str) -> None:
    api_key = os.environ.get("SENDGRID_API_KEY")
    api_key_file = os.environ.get("SENDGRID_API_KEY_FILE")
    if not api_key and api_key_file:
        try:
            api_key = Path(api_key_file).read_text(encoding="utf-8").strip()
        except OSError as error:
            raise HTTPException(
                status_code=503,
                detail="Staff invitation email credentials are unavailable.",
            ) from error
    from_email = os.environ.get("INVITE_FROM_EMAIL")
    public_app_url = os.environ.get("PUBLIC_APP_URL")
    if not api_key or not from_email or not public_app_url:
        raise HTTPException(
            status_code=503,
            detail="Staff invitations are not configured. Contact the deployment administrator.",
        )

    parsed_url = urlsplit(public_app_url)
    if parsed_url.scheme != "https" and parsed_url.hostname not in {"localhost", "127.0.0.1"}:
        raise HTTPException(status_code=503, detail="Staff invitation URL must use HTTPS.")
    invite_url = f"{public_app_url.rstrip('/')}?staffInvite={quote(token)}"
    safe_url = html.escape(invite_url, quote=True)
    payload = {
        "personalizations": [{"to": [{"email": email}]}],
        "from": {"email": from_email},
        "subject": "Invitation to access a medical store workspace",
        "content": [
            {
                "type": "text/plain",
                "value": f"You have been invited to access a store workspace as staff. Accept within 24 hours: {invite_url}",
            },
            {
                "type": "text/html",
                "value": f'<p>You have been invited to access a store workspace as staff.</p><p><a href="{safe_url}">Review and accept invitation</a></p><p>This link expires in 24 hours. If you did not expect this invitation, ignore this email.</p>',
            },
        ],
    }
    request = urllib.request.Request(
        "https://api.sendgrid.com/v3/mail/send",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            if response.status not in (200, 202):
                raise HTTPException(status_code=502, detail="Invitation email provider rejected the request.")
    except urllib.error.HTTPError as error:
        raise HTTPException(status_code=502, detail="Invitation email could not be delivered.") from error
    except urllib.error.URLError as error:
        raise HTTPException(status_code=502, detail="Invitation email service is temporarily unavailable.") from error
    except TimeoutError as error:
        raise HTTPException(status_code=502, detail="Invitation email service is temporarily unavailable.") from error


def _build_label_information(
    information: MedicineLabelInformationInput,
) -> dict[str, str]:
    return {
        **information.model_dump(exclude={"pharmacist_review_confirmed"}),
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
    }


def _medicine_reserved_qty(row: Medicine) -> int:
    return int(getattr(row, "reserved_qty", 0) or 0)


def _jsonable_medicine(row: Medicine, *, include_sales: bool = True) -> dict[str, Any]:
    reserved_qty = _medicine_reserved_qty(row)
    value = {
        "id": int(row.id),
        "name": row.name,
        "generic": row.generic,
        "brand": row.brand,
        "strength": row.strength,
        "dosage_form": row.dosage_form,
        "route": row.route,
        "storage_type": getattr(row, "storage_type", None),
        "company": row.company,
        "category": row.category,
        "stock": row.stock,
        "reserved_qty": reserved_qty,
        "available_stock": max(0, row.stock - reserved_qty),
        "price": float(row.price),
        "expiry": row.expiry,
        "batch_number": getattr(row, "batch_number", None),
        "batch_expiry_date": (
            row.batch_expiry_date.isoformat()
            if getattr(row, "batch_expiry_date", None) is not None
            else None
        ),
        "icon": row.icon,
        "tone": row.tone,
        "public_listed": row.public_listed,
        "prescription_required": row.prescription_required,
        "image_url": public_product_image_url(getattr(row, "image_object_name", None)),
        "image_available": bool(getattr(row, "image_object_name", None)),
        "label_information": getattr(row, "label_information", None),
    }
    if include_sales:
        value["sales"] = row.sales
    return value


def _jsonable_transaction(
    row: Sale | Purchase,
    kind: str,
    *,
    include_customer: bool = True,
) -> dict[str, Any]:
    value = {
        "id": row.id,
        "reference": row.reference,
        "medicineId": row.medicine_id,
        "medicine": row.medicine_name,
        "company": row.company,
        "quantity": row.quantity,
        "unitPrice": float(row.unit_price),
        "amount": float(row.amount),
        "date": row.created_at.astimezone().strftime("%d %b %Y, %I:%M %p"),
        "createdAt": row.created_at.isoformat(),
        "payment": "Supplier purchase" if kind == "purchase" else "Recorded sale",
        "status": "Received" if kind == "purchase" else "Completed",
    }
    if kind == "purchase":
        value["batch_number"] = getattr(row, "batch_number", None)
        value["batch_expiry_date"] = (
            row.batch_expiry_date.isoformat()
            if getattr(row, "batch_expiry_date", None) is not None
            else None
        )
    else:
        value["gst_slab"] = (
            float(row.gst_slab) if getattr(row, "gst_slab", None) is not None else None
        )
    if kind == "sale" and include_customer:
        if row.customer_id and row.customer and (row.customer.name or row.customer.phone):
            value["customer"] = row.customer.name
            value["phone"] = row.customer.phone
            value["customerConsent"] = True
            value["customerConsentAt"] = row.customer.consent_at.isoformat()
            value["customerConsentNoticeVersion"] = row.customer.consent_notice_version
        if row.customer_data_anonymized_at:
            value["customerDataAnonymizedAt"] = row.customer_data_anonymized_at.isoformat()
    return value


def _audit(
    db: Session,
    owner_id: str,
    user_id: str,
    event_type: str,
    collection: str | None = None,
    record_count: int | None = None,
) -> None:
    db.add(
        AuditEvent(
            owner_id=owner_id,
            actor_id=user_id,
            event_type=event_type,
            collection=collection,
            record_count=record_count,
        )
    )


def _ensure_store(db: Session, user: AuthenticatedUser) -> Store:
    store = db.get(Store, user.uid)
    if store is None:
        if user.role != "owner":
            raise HTTPException(status_code=403, detail="The assigned store is unavailable.")
        store = Store(id=user.uid, store_name=(user.name or "My Store")[:120])
        db.add(store)
        db.flush()
        db.add(PrivacySettings(owner_id=user.uid))
        db.flush()
    elif user.role == "owner" and db.get(PrivacySettings, user.uid) is None:
        db.add(PrivacySettings(owner_id=user.uid))
        db.flush()
    return store


def _staff_permissions_for_user(db: Session, user: AuthenticatedUser) -> tuple[str, ...]:
    if user.role != "staff":
        return ()
    permissions: Any = user.staff_permissions
    if permissions is None:
        actor_uid = user.actor_uid
        if not actor_uid:
            raise HTTPException(status_code=403, detail="This staff account has no active store assignment.")
        invitation = db.scalar(
            select(StaffInvitation)
            .where(
                StaffInvitation.owner_id == user.uid,
                StaffInvitation.accepted_by == actor_uid,
                StaffInvitation.accepted_at.is_not(None),
                StaffInvitation.revoked_at.is_(None),
            )
            .order_by(StaffInvitation.accepted_at.desc())
            .limit(1)
            .with_for_update(read=True)
        )
        if invitation is None:
            raise HTTPException(status_code=403, detail="This staff account has no active store assignment.")
        permissions = invitation.permissions
    if not isinstance(permissions, (list, tuple, set, frozenset)):
        raise HTTPException(status_code=503, detail="Staff access settings are invalid.")
    if any(
        not isinstance(permission, str) or permission not in STAFF_PERMISSION_KEYS
        for permission in permissions
    ):
        raise HTTPException(status_code=503, detail="Staff access settings are invalid.")
    return tuple(permission for permission in DEFAULT_STAFF_PERMISSIONS if permission in permissions)


def require_staff_permission(permission: str):
    if permission not in STAFF_PERMISSION_KEYS:
        raise ValueError(f"Unknown staff permission: {permission}")

    def authorize(
        user: AuthenticatedUser = Depends(get_current_user),
        db: Session = Depends(get_tenant_db),
    ) -> AuthenticatedUser:
        if user.role == "owner":
            return user
        if user.role != "staff":
            raise HTTPException(status_code=403, detail="A store account is required.")
        permissions = _staff_permissions_for_user(db, user)
        if permission not in permissions:
            raise HTTPException(status_code=403, detail="The store owner has not granted this access.")
        return replace(user, staff_permissions=permissions)

    return authorize


def _staff_workspace_data(
    data: dict[str, Any], permissions: tuple[str, ...]
) -> dict[str, Any]:
    medicines = data["medicines"]
    if "inventory" not in permissions:
        medicines = [
            medicine
            for medicine in medicines
            if medicine.get("available_stock", medicine.get("stock", 0)) > 0
            and not medicine.get("prescription_required")
        ]
    return {
        "medicines": medicines,
        "sales": [],
        "purchases": [],
    }


@app.get("/health/live")
def liveness() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready")
def readiness(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(select(1))
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="Database unavailable.") from error
    return {"status": "ready"}


@app.get("/readyz")
def readyz(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(select(1))
    except SQLAlchemyError as error:
        raise HTTPException(status_code=503, detail="Database unavailable.") from error
    return {"status": "ready"}


class CheckoutItem(BaseModel):
    drug_id: str
    salt_name: str
    schedule_type: str
    quantity: int = Field(gt=0)


class SecureOrderRequest(BaseModel):
    store_id: str
    customer_name: str
    customer_phone: str
    delivery_address: str
    patient_egfr: float | None = None
    items: list[CheckoutItem]


async def evaluate_checkout_safety(
    db: Session,
    user_id: str,
    cart_salts: list[str],
    patient_egfr: float | None,
) -> dict[str, Any]:
    return await asyncio.to_thread(
        evaluate_checkout_safety_sync,
        db=db,
        user_id=user_id,
        cart_salts=cart_salts,
        patient_egfr=patient_egfr,
    )


@app.post("/api/orders/evaluate-and-create")
async def evaluate_and_create_order(
    payload: SecureOrderRequest,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    if any(schedule_x_blocks_online_order(item.schedule_type) for item in payload.items):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Schedule X medicines cannot be ordered online under Indian law.",
        )

    safety_result = await evaluate_checkout_safety(
        db=db,
        user_id=user.uid,
        cart_salts=[item.salt_name for item in payload.items],
        patient_egfr=payload.patient_egfr,
    )
    requires_review = safety_result["requires_pharmacist_review"] or any(
        item.schedule_type.upper() in {"H", "H1"} for item in payload.items
    )
    guardrail_status = "FLAGGED_PHARMACIST_REVIEW" if requires_review else "PASSED"

    enc_name = field_encryptor.encrypt_field(payload.customer_name)
    enc_phone = field_encryptor.encrypt_field(payload.customer_phone)
    enc_address = field_encryptor.encrypt_field(payload.delivery_address)

    res = db.execute(
        text(
            """
            INSERT INTO online_orders (
                owner_id, customer_uid, customer_email, store_name, region,
                customer_name, customer_phone, delivery_address, items,
                customer_notice_version, customer_name_enc, customer_phone_enc,
                delivery_address_enc, clinical_guardrail_status, payment_status,
                requires_pharmacist_review
            )
            VALUES (
                :sid, :uid, :email, '', '', :name, :phone, :address, :items,
                :notice, :enc_name, :enc_phone, :enc_address, :guardrail,
                'UNPAID', :requires_review
            )
            RETURNING id
            """
        ),
        {
            "sid": payload.store_id,
            "uid": user.uid,
            "email": user.email or "",
            "name": payload.customer_name,
            "phone": payload.customer_phone,
            "address": payload.delivery_address,
            "items": [item.model_dump() for item in payload.items],
            "notice": "2026-12-05-v2",
            "enc_name": enc_name,
            "enc_phone": enc_phone,
            "enc_address": enc_address,
            "guardrail": guardrail_status,
            "requires_review": requires_review,
        },
    )
    order_id = str(res.scalar_one())
    db.commit()
    return {
        "order_id": order_id,
        "clinical_guardrail_status": guardrail_status,
        "requires_pharmacist_review": requires_review,
        "safety_alerts": safety_result["alerts"],
    }


@app.get("/api/features")
def get_feature_flags() -> dict[str, Any]:
    return {
        "features": feature_flags(),
        "synthetic_test_mode": synthetic_test_environment(),
    }


@app.post("/api/synthetic/p1/evaluate")
def evaluate_p1_synthetic_rule(
    body: P1SafetyEvaluationInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, Any]:
    require_feature("p1_safety_rules")
    require_synthetic_test_identity(user)
    payload = body.payload

    try:
        if body.rule == "schedule":
            decision = evaluate_schedule(payload.get("schedule"), source_is_mock=True)
        elif body.rule == "prescription":
            expires_on = date.fromisoformat(payload["expires_on"]) if payload.get("expires_on") else None
            decision = evaluate_prescription(
                prescription_status=payload.get("prescription_status"),
                expires_on=expires_on,
                patient_uid=payload.get("patient_uid"),
                order_patient_uid=payload.get("order_patient_uid"),
                prescribed_quantity=payload.get("prescribed_quantity"),
                dispensed_quantity=payload.get("dispensed_quantity", 0),
                today=date.today(),
            )
        elif body.rule == "remaining_quantity":
            decision = evaluate_remaining_quantity(
                payload["prescribed_quantity"],
                payload["previously_dispensed"],
                payload["requested"],
            )
        elif body.rule == "mrp":
            decision = evaluate_mrp(payload.get("price_paise"), payload.get("mrp_paise"))
        elif body.rule == "dispatch":
            decision = evaluate_dispatch(
                pharmacist_check_status=payload.get("pharmacist_check_status"),
                pharmacist_role=payload.get("pharmacist_role"),
                pharmacist_store_uid=payload.get("pharmacist_store_uid"),
                order_store_uid=payload.get("order_store_uid"),
                registration_valid=payload.get("registration_valid"),
            )
        elif body.rule == "store_license":
            valid_from = date.fromisoformat(payload["valid_from"]) if payload.get("valid_from") else None
            valid_until = date.fromisoformat(payload["valid_until"]) if payload.get("valid_until") else None
            decision = evaluate_store_license(
                status=payload.get("status"),
                license_number=payload.get("license_number"),
                valid_from=valid_from,
                valid_until=valid_until,
                jurisdiction=payload.get("jurisdiction"),
                dispatch_jurisdiction=payload.get("dispatch_jurisdiction"),
                today=date.today(),
            )
        elif body.rule == "batch":
            expiry = date.fromisoformat(payload["expiry"]) if payload.get("expiry") else None
            decision = evaluate_batch(
                expiry=expiry,
                recalled=payload.get("recalled"),
                on_hand=payload.get("on_hand"),
                reserved=payload.get("reserved", 0),
                requested=payload.get("requested", 0),
                minimum_days_to_expiry=payload.get("minimum_days_to_expiry", 90),
                today=date.today(),
            )
        else:
            raise HTTPException(status_code=422, detail="Unsupported synthetic P1 rule.")
    except (KeyError, ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail="Invalid synthetic P1 rule payload.") from error

    return {"rule": body.rule, **decision.as_dict()}


@app.post("/api/synthetic/p1/governance/evaluate")
def evaluate_p1_governance_rule(
    body: P1GovernanceEvaluationInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, Any]:
    require_feature("p1_safety_rules")
    require_synthetic_test_identity(user)
    payload = body.payload

    def parse_datetime(value: str | None) -> datetime | None:
        if not value:
            return None
        return datetime.fromisoformat(value.replace("Z", "+00:00"))

    try:
        if body.rule == "latest_consent":
            decision = latest_purpose_consent(payload.get("events", []), payload["purpose"])
        elif body.rule == "guardian_consent":
            decision = guardian_consent_decision(
                is_minor=payload.get("is_minor", False),
                guardian_verified=payload.get("guardian_verified", False),
                consent_granted=payload.get("consent_granted", False),
            )
        elif body.rule == "step_up":
            decision = step_up_decision(
                role=payload["role"],
                action_sensitivity=payload["action_sensitivity"],
                second_factor_present=payload.get("second_factor_present", False),
                verified_at=parse_datetime(payload.get("verified_at")),
                now=parse_datetime(payload.get("now")) or datetime.now(timezone.utc),
            )
        elif body.rule == "otp_abuse":
            now = parse_datetime(payload.get("now"))
            expires_at = parse_datetime(payload.get("expires_at"))
            if now is None or expires_at is None:
                raise ValueError("OTP timestamps are required.")
            decision = otp_abuse_decision(
                attempts=payload["attempts"],
                resend_count=payload["resend_count"],
                now=now,
                expires_at=expires_at,
                resend_locked_until=parse_datetime(payload.get("resend_locked_until")),
            )
        elif body.rule == "audit_chain":
            decision = verify_audit_chain(payload.get("entries", []))
        elif body.rule == "erasure":
            removable = erasure_plan(payload.get("record_types", []))
            return {
                "rule": body.rule,
                "outcome": "ALLOW",
                "reason_codes": [],
                "removable_record_types": list(removable),
                "mock_only": True,
            }
        elif body.rule == "grievance":
            now = parse_datetime(payload.get("now"))
            due = parse_datetime(payload.get("resolution_due_at"))
            if now is None or due is None:
                raise ValueError("Grievance timestamps are required.")
            decision = grievance_timer_decision(
                now=now,
                acknowledged_at=parse_datetime(payload.get("acknowledged_at")),
                resolution_due_at=due,
                status=payload.get("status", "open"),
            )
        elif body.rule == "breach":
            now = parse_datetime(payload.get("now"))
            discovered = parse_datetime(payload.get("discovered_at"))
            due = parse_datetime(payload.get("notice_due_at"))
            if now is None or discovered is None or due is None:
                raise ValueError("Breach timestamps are required.")
            decision = breach_timer_decision(
                discovered_at=discovered,
                now=now,
                notice_due_at=due,
                incident_status=payload.get("incident_status", "open"),
            )
        elif body.rule == "notification_template":
            decision = registered_notification_template_decision(
                payload.get("template_id"),
                payload.get("registered_templates", []),
            )
        elif body.rule == "payment_credentials":
            decision = payment_credential_check(payload)
        else:
            raise HTTPException(status_code=422, detail="Unsupported synthetic P1 governance rule.")
    except (KeyError, ValueError, TypeError) as error:
        raise HTTPException(status_code=422, detail="Invalid synthetic P1 governance payload.") from error

    return {"rule": body.rule, **decision.as_dict()}


@app.post("/api/synthetic/p2/evaluate")
def evaluate_p2_synthetic_rule(
    body: P2SafetyEvaluationInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, Any]:
    require_feature("p1_safety_rules")
    require_synthetic_test_identity(user)
    payload = body.payload
    try:
        if body.rule == "substitution":
            decision = substitution_comparison_decision(**payload)
        elif body.rule == "consult_lab_consent":
            decision = consult_or_lab_consent_decision(**payload)
        elif body.rule == "teleconsult_drug_list":
            decision = teleconsult_drug_list_decision(**payload)
        elif body.rule == "chronic_refill":
            decision = chronic_refill_decision(**payload)
        elif body.rule == "caregiver_alert":
            decision = caregiver_alert_decision(**payload)
        elif body.rule == "urgent_order":
            decision = urgent_order_decision(**payload)
        elif body.rule == "cold_chain":
            decision = cold_chain_decision(**payload)
        elif body.rule == "adherence_reminder":
            decision = adherence_reminder_decision(**payload)
        else:
            raise HTTPException(status_code=422, detail="Unsupported synthetic P2 rule.")
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(status_code=422, detail="Invalid synthetic P2 rule payload.") from error
    return {"rule": body.rule, **decision.as_dict()}


@app.post("/api/synthetic/p3/evaluate")
def evaluate_p3_synthetic_rule(
    body: P3GovernanceEvaluationInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> dict[str, Any]:
    require_feature("p1_safety_rules")
    require_synthetic_test_identity(user)
    payload = body.payload
    try:
        if body.rule == "supply_planning":
            decision = supply_planning_decision(**payload)
        elif body.rule == "trust_signal":
            decision = trust_signal_decision(**payload)
        elif body.rule == "abha_consent":
            decision = abha_consent_decision(**payload)
        elif body.rule == "model_governance":
            decision = model_governance_decision(**payload)
        elif body.rule == "partner_distribution":
            decision = partner_distribution_decision(**payload)
        else:
            raise HTTPException(status_code=422, detail="Unsupported synthetic P3 rule.")
    except (KeyError, TypeError, ValueError) as error:
        raise HTTPException(status_code=422, detail="Invalid synthetic P3 rule payload.") from error
    return {"rule": body.rule, **decision.as_dict()}


def _medicine_recall_response(recall: MedicineRecall) -> dict[str, Any]:
    return {
        "id": recall.id,
        "country_code": recall.country_code,
        "medicine_name": recall.medicine_name,
        "manufacturer": recall.manufacturer,
        "batch_number": recall.batch_number,
        "recall_reason": recall.recall_reason,
        "source_title": recall.source_title,
        "source_url": recall.source_url,
        "effective_date": recall.effective_date.isoformat() if recall.effective_date else None,
        "is_active": recall.is_active,
        "created_by": recall.created_by,
        "created_at": recall.created_at.isoformat() if recall.created_at else None,
        "updated_at": recall.updated_at.isoformat() if recall.updated_at else None,
    }


@app.get("/api/admin/recalls")
def list_medicine_recalls(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
    country_code: str = Query(default="IN", min_length=2, max_length=2, pattern="^[A-Za-z]{2}$"),
    active_only: bool = False,
    limit: int = Query(default=100, ge=1, le=200),
) -> dict[str, Any]:
    require_feature("medicine_recall_admin")
    statement = select(MedicineRecall).where(
        MedicineRecall.country_code == country_code.upper()
    )
    if active_only:
        statement = statement.where(MedicineRecall.is_active.is_(True))
    rows = db.scalars(
        statement.order_by(MedicineRecall.created_at.desc(), MedicineRecall.id.desc()).limit(limit)
    ).all()
    return {"items": [_medicine_recall_response(row) for row in rows], "limit": limit}


@app.post("/api/admin/recalls", status_code=status.HTTP_201_CREATED)
def create_medicine_recall(
    body: MedicineRecallInput,
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, Any]:
    require_feature("medicine_recall_admin")
    recall = MedicineRecall(
        country_code=body.country_code,
        medicine_name=body.medicine_name,
        manufacturer=body.manufacturer,
        batch_number=body.batch_number,
        recall_reason=body.recall_reason,
        source_title=body.source_title,
        source_url=body.source_url,
        effective_date=body.effective_date,
        created_by=user.actor_uid or user.uid,
    )
    db.add(recall)
    db.flush()
    db.refresh(recall)
    db.add(
        MedicineRecallAuditEvent(
            recall_id=recall.id,
            actor_uid=user.actor_uid or user.uid,
            action="created",
            details={"is_active": True},
        )
    )
    db.commit()
    return _medicine_recall_response(recall)


@app.put("/api/admin/recalls/{recall_id}/status")
def set_medicine_recall_status(
    recall_id: int,
    body: MedicineRecallStatusInput,
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, Any]:
    require_feature("medicine_recall_admin")
    recall = db.get(MedicineRecall, recall_id)
    if recall is None:
        raise HTTPException(status_code=404, detail="Recall record not found.")
    if recall.is_active != body.is_active:
        previous_status = recall.is_active
        recall.is_active = body.is_active
        recall.updated_at = datetime.now(timezone.utc)
        db.add(
            MedicineRecallAuditEvent(
                recall_id=recall.id,
                actor_uid=user.actor_uid or user.uid,
                action="activated" if body.is_active else "deactivated",
                details={"was_active": previous_status, "is_active": body.is_active},
            )
        )
        db.flush()
        db.commit()
    return _medicine_recall_response(recall)


@app.get("/api/admin/recall-audit")
def list_medicine_recall_audit(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
    limit: int = Query(default=100, ge=1, le=200),
) -> dict[str, Any]:
    require_feature("medicine_recall_admin")
    rows = db.execute(
        select(MedicineRecallAuditEvent, MedicineRecall.medicine_name)
        .join(MedicineRecall, MedicineRecall.id == MedicineRecallAuditEvent.recall_id)
        .order_by(MedicineRecallAuditEvent.created_at.desc(), MedicineRecallAuditEvent.id.desc())
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": event.id,
                "recall_id": event.recall_id,
                "medicine_name": medicine_name,
                "actor_uid": event.actor_uid,
                "action": event.action,
                "details": event.details,
                "created_at": event.created_at.isoformat() if event.created_at else None,
            }
            for event, medicine_name in rows
        ],
        "limit": limit,
    }


def _require_synthetic_clinic_verification(user: AuthenticatedUser) -> None:
    require_feature("clinic_verification_mock")
    require_synthetic_test_identity(user)


def _clinic_verification_response(
    application: ClinicVerificationApplication,
) -> dict[str, Any]:
    return {
        "store_id": application.store_id,
        "business_type": application.business_type,
        "legal_name": application.legal_name,
        "license_number": application.license_number,
        "license_expires_on": application.license_expires_on.isoformat(),
        "document_media_type": application.document_media_type,
        "document_size_bytes": application.document_size_bytes,
        "mock_document_ref": application.mock_document_ref,
        "status": application.status,
        "review_note": application.review_note,
        "reviewed_by": application.reviewed_by,
        "submitted_at": application.submitted_at.isoformat() if application.submitted_at else None,
        "reviewed_at": application.reviewed_at.isoformat() if application.reviewed_at else None,
        "is_mock": True,
    }


def _clinic_verification_audit(
    db: Session,
    store_id: str,
    actor_uid: str,
    action: str,
    details: dict[str, Any] | None = None,
) -> None:
    db.add(
        ClinicVerificationAuditEvent(
            store_id=store_id,
            actor_uid=actor_uid,
            action=action,
            details=details or {},
        )
    )


@app.get("/api/storefront/verification")
def get_clinic_verification_application(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    _require_synthetic_clinic_verification(user)
    application = db.get(ClinicVerificationApplication, user.uid)
    if application is not None:
        _clinic_verification_audit(
            db, user.uid, user.actor_uid or user.uid, "owner_viewed"
        )
        db.commit()
        return {"application": _clinic_verification_response(application), "is_mock": True}
    return {"application": None, "is_mock": True}


@app.post("/api/storefront/verification", status_code=status.HTTP_201_CREATED)
def submit_clinic_verification_application(
    body: ClinicVerificationApplicationInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    _require_synthetic_clinic_verification(user)
    application = db.get(ClinicVerificationApplication, user.uid)
    if application is not None and application.status != "mock_rejected":
        raise HTTPException(
            status_code=409,
            detail="Only rejected mock applications can be resubmitted.",
        )

    if application is None:
        application = ClinicVerificationApplication(
            store_id=user.uid,
            business_type=body.business_type,
            legal_name=body.legal_name,
            license_number=body.license_number,
            license_expires_on=body.license_expires_on,
            document_media_type=body.document_media_type,
            document_size_bytes=body.document_size_bytes,
            mock_document_ref=str(uuid4()),
            status="submitted",
            is_mock=True,
        )
        db.add(application)
    else:
        application.business_type = body.business_type
        application.legal_name = body.legal_name
        application.license_number = body.license_number
        application.license_expires_on = body.license_expires_on
        application.document_media_type = body.document_media_type
        application.document_size_bytes = body.document_size_bytes
        application.mock_document_ref = str(uuid4())
        application.status = "submitted"
        application.review_note = None
        application.reviewed_by = None
        application.reviewed_at = None
        application.submitted_at = datetime.now(timezone.utc)

    db.flush()
    db.refresh(application)
    _clinic_verification_audit(
        db,
        user.uid,
        user.actor_uid or user.uid,
        "submitted",
        {"business_type": body.business_type},
    )
    db.commit()
    return {"application": _clinic_verification_response(application), "is_mock": True}


@app.get("/api/admin/clinic-verifications")
def list_clinic_verification_applications(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
    status_filter: Literal["submitted", "mock_approved", "mock_rejected", "all"] = Query(
        default="submitted", alias="status"
    ),
    limit: int = Query(default=100, ge=1, le=200),
) -> dict[str, Any]:
    _require_synthetic_clinic_verification(user)
    statement = select(ClinicVerificationApplication)
    if status_filter != "all":
        statement = statement.where(ClinicVerificationApplication.status == status_filter)
    rows = db.scalars(
        statement.order_by(
            ClinicVerificationApplication.submitted_at.desc(),
            ClinicVerificationApplication.store_id,
        ).limit(limit)
    ).all()
    return {
        "items": [_clinic_verification_response(row) for row in rows],
        "limit": limit,
        "is_mock": True,
    }


@app.get("/api/admin/clinic-verification-audit")
def list_clinic_verification_audit(
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
    limit: int = Query(default=100, ge=1, le=200),
) -> dict[str, Any]:
    _require_synthetic_clinic_verification(user)
    rows = db.scalars(
        select(ClinicVerificationAuditEvent)
        .order_by(
            ClinicVerificationAuditEvent.created_at.desc(),
            ClinicVerificationAuditEvent.id.desc(),
        )
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": event.id,
                "store_id": event.store_id,
                "actor_uid": event.actor_uid,
                "action": event.action,
                "details": event.details,
                "created_at": event.created_at.isoformat() if event.created_at else None,
            }
            for event in rows
        ],
        "limit": limit,
        "is_mock": True,
    }


@app.put("/api/admin/clinic-verifications/{store_id}")
def review_clinic_verification_application(
    store_id: str,
    body: ClinicVerificationReviewInput,
    user: Annotated[AuthenticatedUser, Depends(require_platform_admin)],
    db: Session = Depends(get_platform_admin_db),
) -> dict[str, Any]:
    _require_synthetic_clinic_verification(user)
    application = db.get(ClinicVerificationApplication, store_id)
    if application is None:
        raise HTTPException(status_code=404, detail="Clinic verification application not found.")
    if application.status != "submitted":
        raise HTTPException(
            status_code=409,
            detail="Only submitted mock applications can be reviewed.",
        )
    if body.status == "mock_approved" and application.license_expires_on < date.today():
        raise HTTPException(
            status_code=422,
            detail="An expired license cannot receive even a mock approval.",
        )
    application.status = body.status
    application.review_note = body.review_note
    application.reviewed_by = user.actor_uid or user.uid
    application.reviewed_at = datetime.now(timezone.utc)
    db.flush()
    _clinic_verification_audit(
        db,
        application.store_id,
        user.actor_uid or user.uid,
        body.status,
        {"review_note_present": bool(body.review_note)},
    )
    db.commit()
    return {"application": _clinic_verification_response(application), "is_mock": True}


def _audit_customer_event(
    db: Session,
    user: AuthenticatedUser,
    event_type: str,
    resource_type: str,
    resource_id: str | None = None,
    *,
    owner_id: str | None = None,
    subject_uid: str | None = None,
) -> None:
    db.add(
        CustomerAuditEvent(
            subject_uid=subject_uid or user.uid,
            owner_id=owner_id,
            actor_uid=user.actor_uid or user.uid,
            event_type=event_type,
            resource_type=resource_type,
            resource_id=resource_id,
        )
    )


def _require_customer_consent(
    db: Session,
    user: AuthenticatedUser,
    purpose: str,
) -> None:
    record = db.get(CustomerConsent, (user.uid, purpose))
    if record is None or not record.consented or record.revoked_at is not None:
        raise HTTPException(
            status_code=403,
            detail=f"Active {purpose.replace('_', ' ')} consent is required.",
        )


@app.get("/api/customer/consents")
def get_customer_consents(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    records = db.scalars(
        select(CustomerConsent)
        .where(CustomerConsent.subject_uid == user.uid)
        .order_by(CustomerConsent.purpose)
    ).all()
    _audit_customer_event(
        db, user, "customer.consent.viewed", "consent"
    )
    db.commit()
    return [
        {
            "purpose": record.purpose,
            "granted": record.consented,
            "notice_version": record.notice_version,
            "consented_at": record.consented_at.isoformat()
            if record.consented_at
            else None,
            "revoked_at": record.revoked_at.isoformat() if record.revoked_at else None,
        }
        for record in records
    ]


@app.put("/api/customer/consents")
def update_customer_consent(
    body: CustomerConsentInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    record = db.get(CustomerConsent, (user.uid, body.purpose))
    if record is None:
        record = CustomerConsent(
            subject_uid=user.uid,
            purpose=body.purpose,
            consented=False,
            notice_version=body.notice_version,
            revoked_at=now,
        )
    if body.granted:
        record.consented = True
        record.consented_at = now
        record.revoked_at = None
    else:
        record.consented = False
        record.revoked_at = now
    record.notice_version = body.notice_version
    db.add(record)
    if body.purpose == "medicine_cabinet" and not body.granted:
        cabinet_photos = db.scalars(
            select(MedicineCabinetPhoto).where(
                MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid)
            )
        ).all()
        for photo in cabinet_photos:
            _audit_customer_event(
                db,
                user,
                "medicine_cabinet_photo.deleted_after_cabinet_consent_revocation",
                "medicine_cabinet_photo",
                str(photo.item_id),
            )
        cabinet_items = db.scalars(
            select(MedicineCabinetItem).where(
                MedicineCabinetItem.subject_uid == (user.actor_uid or user.uid)
            )
        ).all()
        for item in cabinet_items:
            _audit_customer_event(
                db,
                user,
                "medicine_cabinet.deleted_after_consent_revocation",
                "medicine_cabinet_item",
                str(item.id),
            )
            db.delete(item)
    if body.purpose == "medicine_cabinet_photo" and not body.granted:
        photos = db.scalars(
            select(MedicineCabinetPhoto).where(
                MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid)
            )
        ).all()
        for photo in photos:
            _audit_customer_event(
                db,
                user,
                "medicine_cabinet_photo.deleted_after_consent_revocation",
                "medicine_cabinet_photo",
                str(photo.item_id),
            )
            db.delete(photo)
    if body.purpose == "prescription_scan" and not body.granted:
        scans = db.scalars(
            select(PrescriptionScan).where(
                PrescriptionScan.customer_uid == (user.actor_uid or user.uid)
            )
        ).all()
        for scan in scans:
            if scan.order_id is None:
                _audit_customer_event(
                    db,
                    user,
                    "prescription_scan.deleted_after_consent_revocation",
                    "prescription_scan",
                    str(scan.id),
                )
                db.delete(scan)
            elif scan.review_status in {"submitted", "in_review"}:
                scan.encrypted_image = None
                scan.review_status = "deleted"
                scan.reviewed_at = now
                _audit_customer_event(
                    db,
                    user,
                    "prescription_scan.deleted_after_consent_revocation",
                    "prescription_scan",
                    str(scan.id),
                    owner_id=scan.owner_id,
                    subject_uid=scan.customer_uid,
                )
    if body.purpose == "push_notifications" and not body.granted:
        db.execute(
            text(
                """
                UPDATE push_devices
                SET revoked_at = :revoked_at
                WHERE subject_uid = :subject_uid AND revoked_at IS NULL
                """
            ),
            {"revoked_at": now, "subject_uid": user.uid},
        )
    _audit_customer_event(
        db,
        user,
        "customer.consent.granted" if body.granted else "customer.consent.revoked",
        "consent",
        body.purpose,
    )
    db.commit()
    return {
        "purpose": record.purpose,
        "granted": record.consented,
        "notice_version": record.notice_version,
        "consented_at": record.consented_at.isoformat()
        if record.consented_at
        else None,
        "revoked_at": record.revoked_at.isoformat() if record.revoked_at else None,
    }


@app.get("/api/customer/audit")
def get_customer_audit_events(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    events = db.scalars(
        select(CustomerAuditEvent)
        .where(CustomerAuditEvent.subject_uid == user.uid)
        .order_by(CustomerAuditEvent.created_at.desc(), CustomerAuditEvent.id.desc())
        .limit(200)
    ).all()
    _audit_customer_event(db, user, "customer.audit.viewed", "audit_log")
    db.commit()
    return [
        {
            "id": event.id,
            "event_type": event.event_type,
            "resource_type": event.resource_type,
            "resource_id": event.resource_id,
            "created_at": event.created_at.isoformat(),
        }
        for event in events
    ]


@app.post("/api/customer/activate")
def activate_customer_account(
    user: Annotated[AuthenticatedUser, Depends(get_customer_activation_user)],
    customer: CustomerActivationInput,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    require_staging_synthetic_identity(user)
    if user.role != "unassigned":
        raise HTTPException(status_code=409, detail="This account already has a role assignment.")
    actor_uid = user.actor_uid or user.uid
    db.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": actor_uid},
    )
    if db.get(Store, actor_uid) is not None:
        raise HTTPException(status_code=409, detail="A store-owner account cannot be converted to a customer account.")
    firebase_user = firebase_admin_auth.get_user(actor_uid, app=get_identity_platform_app())
    claims = dict(firebase_user.custom_claims or {})
    if claims.get("store_role") is not None:
        raise HTTPException(status_code=409, detail="This account already has a role assignment.")
    firebase_admin_auth.update_user(
        actor_uid,
        display_name=f"{customer.first_name} {customer.last_name}",
        app=get_identity_platform_app(),
    )
    claims["store_role"] = "customer"
    claims.pop("store_owner_id", None)
    firebase_admin_auth.set_custom_user_claims(actor_uid, claims, app=get_identity_platform_app())
    return {"status": "activated", "message": "Customer account enabled."}


@app.get("/api/storefront/settings")
def get_storefront_settings(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    store = _ensure_store(db, user)
    db.commit()
    return {
        "enabled": _public_storefront_is_available(store),
        "store_name": store.store_name,
        "store_address": store.store_address or "",
        "region": store.region or "",
        "postal_code": store.postal_code or "",
        "latitude": store.latitude,
        "longitude": store.longitude,
        "contact_phone": store.contact_phone or "",
        "contact_email": store.contact_email or "",
        "notification_email": store.notification_email,
    }


@app.post("/api/public/catalog")
def search_public_catalog(
    body: PublicCatalogSearchInput,
    db: Session = Depends(get_db),
    user: AuthenticatedUser | None = Depends(get_optional_verified_user),
) -> list[dict[str, Any]]:
    return get_public_catalog(
        query=body.query,
        region=body.region,
        postal_code=body.postal_code,
        category=body.category,
        ai_assist=body.ai_assist,
        db=db,
        user=user,
    )


@app.post("/api/public/catalog/suggestions")
def suggest_public_medicines(
    body: PublicMedicineSuggestionsInput,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    stores = _public_stores_for_search(
        db=db,
        region=body.region,
        postal_code="",
        latitude=body.latitude,
        longitude=body.longitude,
    )
    if not stores:
        return {"suggestions": [], "correction": None}

    medicines = db.scalars(
        select(Medicine)
        .where(
            Medicine.owner_id.in_([store.id for store in stores]),
            Medicine.public_listed.is_(True),
        )
        .order_by(Medicine.name)
        .limit(1000)
    ).all()
    return _rank_public_medicine_suggestions(body.query, medicines)


@app.post("/api/public/catalog/categories")
def get_public_catalog_categories(
    body: PublicCatalogCategoriesInput,
    db: Session = Depends(get_db),
) -> list[str]:
    stores = _public_stores_for_search(
        db=db,
        region=body.region,
        postal_code="",
        latitude=body.latitude,
        longitude=body.longitude,
    )
    if not stores:
        return []

    categories = db.scalars(
        select(Medicine.category)
        .where(
            Medicine.owner_id.in_([store.id for store in stores]),
            Medicine.public_listed.is_(True),
        )
        .distinct()
    ).all()
    normalized_categories = sorted(
        {category.strip() for category in categories if category and category.strip()},
        key=lambda category: (category.casefold(), category),
    )
    unique_categories: dict[str, str] = {}
    for category in normalized_categories:
        unique_categories.setdefault(category.casefold(), category)
    return list(unique_categories.values())


def get_public_catalog(
    query: str = "",
    region: str = "",
    postal_code: str = "",
    category: str = "",
    ai_assist: bool = False,
    db: Session = Depends(get_db),
    user: AuthenticatedUser | None = Depends(get_optional_verified_user),
) -> list[dict[str, Any]]:
    return _search_public_catalog(
        query=query,
        region=region,
        postal_code=postal_code,
        category=category,
        ai_assist=ai_assist,
        db=db,
        user=user,
    )


@app.post("/api/public/catalog/nearby")
def get_nearby_public_catalog(
    body: NearbyCatalogSearchInput,
    db: Session = Depends(get_db),
    user: AuthenticatedUser | None = Depends(get_optional_verified_user),
) -> list[dict[str, Any]]:
    return _search_public_catalog(
        query=body.query,
        region="",
        postal_code="",
        category=body.category,
        ai_assist=body.ai_assist,
        db=db,
        user=user,
        latitude=body.latitude,
        longitude=body.longitude,
    )


def _haversine_km(latitude: float, longitude: float, store_latitude: float, store_longitude: float) -> float:
    latitude_delta = math.radians(store_latitude - latitude)
    longitude_delta = math.radians(store_longitude - longitude)
    haversine = (
        math.sin(latitude_delta / 2) ** 2
        + math.cos(math.radians(latitude))
        * math.cos(math.radians(store_latitude))
        * math.sin(longitude_delta / 2) ** 2
    )
    return 6371.0 * 2 * math.asin(math.sqrt(min(1.0, haversine)))


def _public_stores_for_search(
    *,
    db: Session,
    region: str,
    postal_code: str,
    latitude: float | None,
    longitude: float | None,
) -> list[Store]:
    stores_query = select(Store).where(Store.public_storefront_enabled.is_(True))
    if APP_ENV == "production":
        if not VERIFIED_PUBLIC_STORE_IDS:
            return []
        stores_query = stores_query.where(Store.id.in_(VERIFIED_PUBLIC_STORE_IDS))
    nearby = latitude is not None and longitude is not None
    if nearby:
        latitude_radians = func.radians(latitude)
        store_latitude_radians = func.radians(Store.latitude)
        latitude_delta = store_latitude_radians - latitude_radians
        longitude_delta = func.radians(Store.longitude - longitude)
        haversine = (
            func.pow(func.sin(latitude_delta / 2), 2)
            + func.cos(latitude_radians)
            * func.cos(store_latitude_radians)
            * func.pow(func.sin(longitude_delta / 2), 2)
        )
        distance = 6371.0 * 2 * func.asin(func.sqrt(func.least(1.0, haversine)))
        stores_query = stores_query.where(
            Store.latitude.is_not(None),
            Store.longitude.is_not(None),
            distance <= 25,
        ).order_by(distance, Store.store_name)
        stores = db.scalars(stores_query).all()
        stores = [
            store
            for store in stores
            if store.latitude is not None
            and store.longitude is not None
            and _haversine_km(
                latitude,
                longitude,
                store.latitude,
                store.longitude,
            ) <= 25
        ]
        stores.sort(
            key=lambda store: (
                _haversine_km(
                    latitude,
                    longitude,
                    store.latitude,
                    store.longitude,
                ),
                store.store_name,
            )
        )
        return stores

    if region:
        stores_query = stores_query.where(func.lower(Store.region) == region.casefold())
    if postal_code:
        stores_query = stores_query.where(Store.postal_code == postal_code)
    return db.scalars(stores_query.order_by(Store.store_name)).all()


def _normalize_medicine_match(value: str) -> str:
    return "".join(character for character in value.casefold() if character.isalnum())


def _rank_public_medicine_suggestions(
    query: str,
    medicines: list[Medicine],
) -> dict[str, Any]:
    normalized_query = _normalize_medicine_match(query)
    ranked: dict[str, tuple[int, float, str]] = {}
    fuzzy_candidates = []
    for medicine in medicines:
        name = medicine.name.strip()
        normalized_name = _normalize_medicine_match(name)
        if not normalized_name:
            continue
        fields = [
            name,
            getattr(medicine, "generic", ""),
            getattr(medicine, "brand", ""),
        ]
        normalized_fields = [
            _normalize_medicine_match(value or "") for value in fields
        ]
        if normalized_query == normalized_name:
            rank = (0, 1.0)
        elif normalized_name.startswith(normalized_query):
            rank = (1, 1.0)
        elif any(value.startswith(normalized_query) for value in normalized_fields):
            rank = (2, 1.0)
        elif any(normalized_query in value for value in normalized_fields):
            rank = (3, 1.0)
        elif len(normalized_query) >= 5:
            fuzzy_candidates.append((name, normalized_name, fields, normalized_fields))
            continue
        else:
            continue

        current = ranked.get(normalized_name)
        candidate = (rank[0], rank[1], name)
        if current is None or (rank[0], -rank[1], name) < (
            current[0],
            -current[1],
            current[2],
        ):
            ranked[normalized_name] = candidate

    if not ranked:
        for name, normalized_name, fields, normalized_fields in fuzzy_candidates:
            tokens = {
                token.casefold()
                for value in fields
                for token in re.findall(r"[^\W_]+", value or "")
            }
            tokens.update(value for value in normalized_fields if value)
            similarity = max(
                (
                    SequenceMatcher(None, normalized_query, token).ratio()
                    for token in tokens
                    if len(token) >= 5
                ),
                default=0.0,
            )
            if similarity >= 0.82:
                current = ranked.get(normalized_name)
                candidate = (4, similarity, name)
                if current is None or (-similarity, name) < (
                    -current[1],
                    current[2],
                ):
                    ranked[normalized_name] = candidate

    ordered = sorted(
        ranked.values(),
        key=lambda item: (item[0], -item[1], item[2].casefold()),
    )
    fuzzy = [item for item in ordered if item[0] == 4]
    correction = None
    if fuzzy and fuzzy[0][1] >= 0.88:
        runner_up_score = fuzzy[1][1] if len(fuzzy) > 1 else 0.0
        if fuzzy[0][1] - runner_up_score >= 0.05:
            correction = fuzzy[0][2]
    return {
        "suggestions": [item[2] for item in ordered[:10]],
        "correction": correction,
    }


def _search_public_catalog(
    *,
    query: str,
    region: str,
    postal_code: str,
    category: str,
    ai_assist: bool,
    db: Session,
    user: AuthenticatedUser | None,
    latitude: float | None = None,
    longitude: float | None = None,
) -> list[dict[str, Any]]:
    nearby = latitude is not None and longitude is not None
    normalized_region = region.strip()
    normalized_postal_code = postal_code.strip()
    normalized_category = category.strip()
    if normalized_region and len(normalized_region) < 2:
        raise HTTPException(status_code=422, detail="Enter a city, locality, or region name.")
    if normalized_postal_code and not re.fullmatch(r"[1-9][0-9]{5}", normalized_postal_code):
        raise HTTPException(status_code=422, detail="Enter a valid six-digit Indian PIN code.")
    if not nearby and normalized_postal_code and not normalized_region:
        raise HTTPException(status_code=422, detail="Choose a city or locality when filtering by PIN code.")
    if ai_assist and (user is None or user.role != "customer"):
        raise HTTPException(
            status_code=401 if user is None else 403,
            detail="Sign in with a verified customer account to use AI-assisted search.",
        )
    stores = _public_stores_for_search(
        db=db,
        region=normalized_region,
        postal_code=normalized_postal_code,
        latitude=latitude,
        longitude=longitude,
    )
    if not stores:
        return []
    store_ids = [store.id for store in stores]
    search = query.strip()[:100]
    if search and normalized_region:
        store_analytics.record_public_search_topic(db, normalized_region, search)
    medicines_query = select(Medicine).where(
        Medicine.owner_id.in_(store_ids),
        Medicine.public_listed.is_(True),
    )
    if normalized_category:
        medicines_query = medicines_query.where(
            func.lower(Medicine.category) == normalized_category.casefold()
        )
    if search:
        pattern = f"%{search}%"
        medicines_query = medicines_query.where(
            Medicine.name.ilike(pattern)
            | Medicine.generic.ilike(pattern)
            | Medicine.brand.ilike(pattern)
            | Medicine.company.ilike(pattern)
        )
    medicines = (
        db.scalars(medicines_query.order_by(Medicine.name).limit(1000)).all()
        if search or normalized_category
        else []
    )
    ai_matched_ids: set[int] = set()
    if search and ai_assist and not medicines and not _is_medical_advice_request(search):
        candidate_query = select(Medicine).where(
            Medicine.owner_id.in_(store_ids),
            Medicine.public_listed.is_(True),
        )
        if normalized_category:
            candidate_query = candidate_query.where(
                func.lower(Medicine.category) == normalized_category.casefold()
            )
        candidate_medicines = db.scalars(
            candidate_query.order_by(Medicine.name).limit(251)
        ).all()
        if len(candidate_medicines) > 250:
            raise HTTPException(
                status_code=422,
                detail="AI matching is limited to 250 local listings. Use a more specific name or search without AI.",
            )
        if candidate_medicines:
            safe_query, rerank_candidates = retrieve_catalog_candidates(
                search,
                [
                    {
                        "id": medicine.id,
                        "name": medicine.name,
                        "generic": medicine.generic,
                        "brand": medicine.brand,
                    }
                    for medicine in candidate_medicines
                ],
            )
            try:
                if rerank_candidates:
                    ai_matched_ids = match_catalog_ids(
                        safe_query,
                        rerank_candidates,
                    )
            except VertexAIError as error:
                raise HTTPException(status_code=503, detail=str(error)) from error
        medicines = [
            medicine for medicine in candidate_medicines
            if medicine.id in ai_matched_ids
        ]
    by_store: dict[str, list[dict[str, Any]]] = {store.id: [] for store in stores}
    for medicine in medicines:
        by_store[medicine.owner_id].append(
            {
                "id": medicine.id,
                "name": medicine.name,
                "generic": medicine.generic,
                "brand": medicine.brand,
                "strength": getattr(medicine, "strength", None),
                "dosage_form": getattr(medicine, "dosage_form", None),
                "route": getattr(medicine, "route", None),
                "storage_type": getattr(medicine, "storage_type", None),
                "company": medicine.company,
                "category": medicine.category,
                "price": str(medicine.price),
                "available": medicine.stock > _medicine_reserved_qty(medicine),
                "prescription_required": medicine.prescription_required,
                "image_url": public_product_image_url(
                    getattr(medicine, "image_object_name", None)
                ),
                "image_available": bool(getattr(medicine, "image_object_name", None)),
                "ai_assisted": medicine.id in ai_matched_ids,
                "label_information": _public_label_information(
                    getattr(medicine, "label_information", None)
                ),
            }
        )
    result = [
        {
            "id": store.id,
            "name": store.store_name,
            "address": store.store_address,
            "region": store.region,
            "postal_code": store.postal_code,
            **(
                {
                    "latitude": store.latitude,
                    "longitude": store.longitude,
                }
                if getattr(store, "latitude", None) is not None
                and getattr(store, "longitude", None) is not None
                else {}
            ),
            "phone": store.contact_phone,
            "email": store.contact_email,
            "medicines": by_store[store.id],
            **(
                {
                    "distance_km": round(
                        _haversine_km(
                            latitude,
                            longitude,
                            store.latitude,
                            store.longitude,
                        ),
                        1,
                    )
                }
                if nearby and store.latitude is not None and store.longitude is not None
                else {}
            ),
        }
        for store in stores
    ]
    if nearby:
        result.sort(key=lambda store: (store["distance_km"], store["name"]))
    return result


@app.put("/api/storefront/settings")
def update_storefront_settings(
    body: StorefrontSettingsInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    store = _ensure_store(db, user)
    if body.enabled and APP_ENV == "production" and store.id not in VERIFIED_PUBLIC_STORE_IDS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Public listing is disabled until the platform independently verifies "
                "this pharmacy and its responsible pharmacist. Contact the marketplace operator."
            ),
        )
    store.public_storefront_enabled = body.enabled
    store.store_name = body.store_name
    store.store_address = body.store_address
    store.region = body.region
    store.postal_code = body.postal_code
    store.latitude = body.latitude
    store.longitude = body.longitude
    store.contact_phone = body.contact_phone
    store.contact_email = body.contact_email
    store.notification_email = body.notification_email
    _audit(db, user.uid, user.actor_uid or user.uid, "storefront.settings.updated")
    db.commit()
    return {
        "enabled": _public_storefront_is_available(store),
        "store_name": store.store_name,
        "store_address": store.store_address or "",
        "region": store.region or "",
        "postal_code": store.postal_code or "",
        "latitude": store.latitude,
        "longitude": store.longitude,
        "contact_phone": store.contact_phone or "",
        "contact_email": store.contact_email or "",
        "notification_email": store.notification_email,
    }


def _prescription_aad(scan: PrescriptionScan, purpose: str) -> bytes:
    return (
        f"prescription-scan:{scan.id}:{scan.owner_id}:{scan.customer_uid}:{purpose}"
    ).encode("utf-8")


def _order_items(order: OnlineOrder) -> list[dict[str, Any]]:
    scan = getattr(order, "prescription_scan", None)
    if scan is not None and scan.encrypted_order_items:
        return decrypt_json(
            scan.encrypted_order_items,
            _prescription_aad(scan, "order-items"),
            scan.encryption_key_version,
        )
    return order.items


def _order_bill(order: OnlineOrder) -> dict[str, Any] | None:
    scan = getattr(order, "prescription_scan", None)
    if scan is not None and scan.encrypted_bill:
        return decrypt_json(
            scan.encrypted_bill,
            _prescription_aad(scan, "bill"),
            scan.encryption_key_version,
        )
    return order.bill


def _jsonable_order(order: OnlineOrder) -> dict[str, Any]:
    scan = getattr(order, "prescription_scan", None)
    customer_name_enc = getattr(order, "customer_name_enc", None)
    customer_phone_enc = getattr(order, "customer_phone_enc", None)
    delivery_address_enc = getattr(order, "delivery_address_enc", None)
    customer_name = (
        field_encryptor.decrypt_field(customer_name_enc)
        if customer_name_enc
        else order.customer_name
    )
    customer_phone = (
        field_encryptor.decrypt_field(customer_phone_enc)
        if customer_phone_enc
        else order.customer_phone
    )
    delivery_address = (
        field_encryptor.decrypt_field(delivery_address_enc)
        if delivery_address_enc
        else order.delivery_address
    )
    return {
        "id": order.id,
        "store_id": order.owner_id,
        "store_name": order.store_name,
        "customer_email": order.customer_email,
        "customer_name": customer_name,
        "customer_phone": customer_phone,
        "delivery_address": delivery_address or None,
        "fulfillment_preference": getattr(
            order, "fulfillment_preference", "home_delivery"
        ),
        "requested_fulfillment_window": getattr(
            order, "requested_fulfillment_window", None
        ),
        "region": order.region,
        "items": _order_items(order),
        "sourcing_medicine_name": order.sourcing_medicine_name,
        "sourcing_quantity": order.sourcing_quantity,
        "region_postal_code": order.region_postal_code,
        "bill": _order_bill(order),
        "prescription_scan_id": scan.id if scan is not None else None,
        "prescription_review_status": scan.review_status if scan is not None else None,
        "family_profile_id": getattr(order, "family_profile_id", None),
        "status": order.status,
        "requires_pharmacist_review": order.requires_pharmacist_review,
        "clinical_guardrail_status": getattr(order, "clinical_guardrail_status", "PENDING_CHECK"),
        "pharmacist_verified_by": getattr(order, "pharmacist_verified_by", None),
        "created_at": order.created_at.isoformat(),
        "updated_at": order.updated_at.isoformat(),
    }


def _build_order_bill(
    order: OnlineOrder, store: Store, body: OrderStatusInput
) -> dict[str, Any]:
    if body.bill_lines is None or not body.bill_lines:
        raise HTTPException(status_code=422, detail="Add final item prices before confirming this request.")
    if not body.payment_details.strip():
        raise HTTPException(status_code=422, detail="Add payment instructions before issuing the bill.")
    if (
        getattr(order, "fulfillment_preference", "home_delivery") == "store_pickup"
        and body.delivery_fee != Decimal("0")
    ):
        raise HTTPException(
            status_code=422,
            detail="Counter pickup requests cannot include a delivery fee.",
        )

    expected_lines = (
        [(order.sourcing_medicine_name, order.sourcing_quantity)]
        if order.sourcing_medicine_name
        else [(item["name"], item["quantity"]) for item in _order_items(order)]
    )
    supplied_lines = [(line.name, line.quantity) for line in body.bill_lines]
    if supplied_lines != expected_lines:
        raise HTTPException(
            status_code=422,
            detail="Bill items and quantities must match the customer's request.",
        )

    lines = []
    subtotal = Decimal("0")
    for line in body.bill_lines:
        amount = (line.unit_price * line.quantity).quantize(Decimal("0.01"))
        subtotal += amount
        lines.append(
            {
                "name": line.name,
                "quantity": line.quantity,
                "unit_price": str(line.unit_price),
                "amount": str(amount),
            }
        )
    total = (subtotal + body.delivery_fee + body.tax_amount).quantize(Decimal("0.01"))
    if total <= 0:
        raise HTTPException(status_code=422, detail="The bill total must be greater than zero.")

    return {
        "issued_at": datetime.now(timezone.utc).isoformat(),
        "store": {
            "name": store.store_name,
            "address": store.store_address or "",
            "region": store.region or "",
            "postal_code": store.postal_code or "",
            "phone": store.contact_phone or "",
            "email": store.contact_email or "",
        },
        "items": lines,
        "subtotal": str(subtotal.quantize(Decimal("0.01"))),
        "delivery_fee": str(body.delivery_fee),
        "tax_amount": str(body.tax_amount),
        "total": str(total),
        "payment_details": body.payment_details.strip(),
        "payment_note": "No online payment was collected. Arrange payment using the store's instructions.",
    }


def _validate_order_transition(
    order: OnlineOrder, next_status: str, pharmacist_review_completed: bool = False
) -> None:
    allowed = {
        "requested": {"reviewing", "declined"},
        "reviewing": {"confirmed", "declined"},
        "confirmed": {"completed", "declined"},
        "declined": set(),
        "completed": set(),
    }
    if next_status not in allowed.get(order.status, set()):
        raise HTTPException(status_code=409, detail="This order status transition is not allowed.")
    if next_status == "completed" and not synthetic_test_environment():
        raise HTTPException(
            status_code=409,
            detail="Order completion and dispensing are not enabled in this release.",
        )
    if (
        next_status == "confirmed"
        and order.requires_pharmacist_review
        and not synthetic_test_environment()
    ):
        raise HTTPException(
            status_code=409,
            detail="A verified pharmacist workflow is not configured; this request cannot be confirmed.",
        )
    if (
        next_status == "confirmed"
        and order.requires_pharmacist_review
        and not pharmacist_review_completed
    ):
        raise HTTPException(
            status_code=409,
            detail="A pharmacist must review this request before it can be confirmed.",
        )


def _is_medical_advice_request(body: str) -> bool:
    lowered = body.casefold()
    return bool(re.search(
        r"\b(symptom\w*|diagnos\w*|treat\w*|dosage\w*|dose\w*|side effects?|"
        r"adverse reactions?|pregnan\w*|interact\w*|safe to take|can i take|"
        r"should i take|what should i|how much should|how to use|medical advice|"
        r"overdose\w*|allergic reactions?|headache\w*|fever\w*|pain\w*|cough\w*|"
        r"rash\w*|nausea\w*|vomit\w*|diarrh\w*|breath\w*|chest pain|bleed\w*|"
        r"swelling|dizz\w*|blood pressure|blood sugar|pregnant|my child)\b",
        lowered,
    ))


def _store_support_intent(body: str) -> str | None:
    lowered = body.casefold()
    if re.search(
        r"\b(where are you located|where is (?:the )?(?:store|pharmacy)|"
        r"(?:store|pharmacy) address|(?:store|pharmacy) location|"
        r"directions to (?:the )?(?:store|pharmacy))\b",
        lowered,
    ):
        return "store_location"
    if re.search(
        r"\b(phone number|contact details|contact information|"
        r"email address|how can i (?:call|contact|email))\b",
        lowered,
    ):
        return "store_contact"
    if re.search(
        r"\b(how (?:do i|can i) (?:place|make|send) (?:an )?(?:order|request)|"
        r"how to (?:order|request)|ordering process|order process|request process)\b",
        lowered,
    ):
        return "order_process"
    return None


def _matching_chat_medicines(body: str, medicines: list[Medicine]) -> list[Medicine]:
    lowered = body.casefold()
    return [
        medicine
        for medicine in medicines
        if any(
            term
            and len(term.strip()) >= 3
            and re.search(rf"(?<!\w){re.escape(term.strip().casefold())}(?!\w)", lowered)
            for term in (medicine.name, medicine.generic, medicine.brand)
        )
    ]


def _store_chat_bot_reply(
    body: str,
    medicines: list[Medicine],
    ai_matched_ids: set[int] | None = None,
    ai_intent: str | None = None,
    store: Store | None = None,
) -> str:
    if _is_medical_advice_request(body):
        return (
            "I’m the store’s automated assistant and can’t provide medical advice. "
            "Please contact a pharmacist or healthcare professional. For a serious "
            "reaction or overdose, seek emergency medical help now."
        )

    matches = _matching_chat_medicines(body, medicines)

    if not matches and ai_matched_ids:
        matches = [medicine for medicine in medicines if medicine.id in ai_matched_ids]

    if matches:
        medicine = max(matches, key=lambda item: len(item.name))
        availability = (
            "currently listed as available"
            if medicine.stock > _medicine_reserved_qty(medicine)
            else "currently listed as out of stock"
        )
        prescription = (
            " A prescription is required and a pharmacist must review the request."
            if medicine.prescription_required
            else ""
        )
        return (
            f"{medicine.name} is {availability}. Listed price: ₹{medicine.price}."
            f"{prescription} Availability and price must be confirmed by the store. "
            "I can’t advise on use or treatment."
        )

    if ai_intent == "store_location" and store:
        address = store.store_address or "Contact the store for its address."
        return f"{store.store_name} is located at {address}."
    if ai_intent == "store_contact" and store:
        contacts = [
            value
            for value in (store.contact_phone, store.contact_email)
            if value
        ]
        if contacts:
            return f"You can contact {store.store_name} at {' or '.join(contacts)}."
    if ai_intent == "order_process":
        return (
            "Choose this pharmacy, add a listed medicine to an order request, or "
            "send a sourcing request. The store must confirm stock, final price, "
            "prescription review, and delivery before fulfilling it."
        )

    return (
        "I’m the store’s automated assistant. I can check the public listing for "
        "medicine availability and price, but a store team member must confirm "
        "other requests. Please don’t share symptoms or ask for medical advice here."
    )


def _send_order_notification(email: str | None) -> str:
    if _order_notification_mode() == "local":
        return "local_only"
    if not email:
        return "not_configured"
    api_key = os.environ.get("SENDGRID_API_KEY")
    api_key_file = os.environ.get("SENDGRID_API_KEY_FILE")
    if not api_key and api_key_file:
        try:
            api_key = Path(api_key_file).read_text(encoding="utf-8").strip()
        except OSError:
            return "failed"
    from_email = os.environ.get("INVITE_FROM_EMAIL")
    if not api_key or not from_email:
        return "not_configured"
    payload = {
        "personalizations": [{"to": [{"email": email}]}],
        "from": {"email": from_email},
        "subject": "New medical store order request",
        "content": [
            {
                "type": "text/plain",
                "value": "A customer submitted an order request. Sign in to your store dashboard to review the request and customer details. Do not confirm delivery or payment until availability and any prescription have been reviewed by a pharmacist.",
            }
        ],
    }
    request = urllib.request.Request(
        "https://api.sendgrid.com/v3/mail/send",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return "sent" if response.status in (200, 202) else "failed"
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError):
        return "failed"


def _send_customer_whatsapp_order_update(
    db: Session,
    customer_uid: str,
    verified_phone: str | None = None,
) -> str:
    db.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": customer_uid},
    )
    consent = db.get(CustomerConsent, (customer_uid, "whatsapp_order_updates"))
    if (
        consent is None
        or not getattr(consent, "consented", False)
        or getattr(consent, "revoked_at", None) is not None
    ):
        db.rollback()
        return "not_opted_in"

    if (
        os.environ.get("WHATSAPP_NOTIFICATION_MODE", "local").strip().lower() != "api"
        or os.environ.get("APP_ENV", "development").strip().lower()
        not in {"staging", "production"}
    ):
        db.rollback()
        return _send_whatsapp_order_update(None)

    phone_number = verified_phone
    if not phone_number:
        try:
            identity = firebase_admin_auth.get_user(
                customer_uid, app=get_identity_platform_app()
            )
            phone_number = identity.phone_number
        except (FirebaseError, RuntimeError):
            db.rollback()
            logger.exception("Could not resolve verified WhatsApp recipient.")
            return "failed"
    db.rollback()
    return _send_whatsapp_order_update(phone_number)


def _family_profile_allergies(profile: FamilyProfile) -> list[str]:
    allergies = profile.allergies or []
    if profile.encrypted_allergies:
        try:
            allergies = json.loads(field_encryptor.decrypt_field(profile.encrypted_allergies) or "[]")
        except (GoogleAPICallError, InvalidToken, RuntimeError, TypeError, ValueError) as error:
            raise HTTPException(
                status_code=503,
                detail="Stored allergy information could not be verified. The request was blocked.",
            ) from error
    if not isinstance(allergies, list) or any(not isinstance(value, str) for value in allergies):
        raise HTTPException(
            status_code=503,
            detail="Stored allergy information could not be verified. The request was blocked.",
        )
    return allergies


def _family_profile_allergy_terms(profile: FamilyProfile) -> set[str]:
    return {
        allergy.strip().casefold()
        for allergy in _family_profile_allergies(profile)
        if allergy.strip()
    }


@app.post("/api/public/orders", status_code=status.HTTP_201_CREATED)
def create_public_order(
    body: PublicOrderInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_staging_synthetic_identity(user)
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This store is not accepting online requests.")
    if (
        (store.region or "").casefold() != body.region.casefold()
        or (
            body.region_postal_code is not None
            and store.postal_code != body.region_postal_code
        )
    ):
        raise HTTPException(status_code=422, detail="The selected pharmacy is outside your chosen region.")
    item_ids = [line.medicine_id for line in body.items]
    if len(set(item_ids)) != len(item_ids):
        raise HTTPException(status_code=422, detail="Each medicine can only appear once in the request.")
    medicines = db.scalars(
        select(Medicine)
        .where(
            Medicine.owner_id == store.id,
            Medicine.public_listed.is_(True),
            Medicine.id.in_(item_ids),
        )
        .with_for_update()
    ).all()
    medicine_map = {medicine.id: medicine for medicine in medicines}
    if len(medicine_map) != len(item_ids):
        raise HTTPException(status_code=422, detail="One or more requested medicines are no longer listed.")
    if (
        any(getattr(medicine, "storage_type", None) == "COLD_CHAIN" for medicine in medicine_map.values())
        and not body.cold_chain_handling_acknowledged
    ):
        raise HTTPException(
            status_code=422,
            detail="Confirm that the pharmacy must verify insulated cold-chain handling before accepting this request.",
        )
    if any(medicine.prescription_required for medicine in medicine_map.values()) and not synthetic_test_environment():
        raise HTTPException(
            status_code=409,
            detail="Prescription-required products are unavailable until a verified pharmacist workflow is configured.",
        )
    if body.family_profile_id is not None:
        require_feature("family_profiles")
        profile = db.scalar(
            select(FamilyProfile).where(
                FamilyProfile.id == body.family_profile_id,
                FamilyProfile.subject_uid == (user.actor_uid or user.uid),
            )
        )
        if profile is None:
            raise HTTPException(status_code=404, detail="Family profile not found.")
        allergy_terms = _family_profile_allergy_terms(profile)
        for line in body.items:
            medicine = medicine_map[line.medicine_id]
            searchable = " ".join(
                [medicine.name, medicine.generic, medicine.brand]
            ).casefold()
            if any(term and term in searchable for term in allergy_terms):
                raise HTTPException(
                    status_code=409,
                    detail="Allergy guard blocked this cart item. Review the cart or ask a pharmacist.",
                )
    prescription_scan: PrescriptionScan | None = None
    if body.prescription_scan_id is not None:
        require_feature("prescription_scan")
        require_synthetic_test_identity(user)
        consent = db.get(CustomerConsent, (user.uid, "prescription_scan"))
        prescription_scan = db.scalar(
            select(PrescriptionScan)
            .where(
                PrescriptionScan.id == body.prescription_scan_id,
                PrescriptionScan.owner_id == store.id,
                PrescriptionScan.customer_uid == (user.actor_uid or user.uid),
            )
            .with_for_update()
        )
        if (
            consent is None
            or not consent.consented
            or prescription_scan is None
            or prescription_scan.order_id is not None
            or prescription_scan.review_status != "scanned"
            or prescription_scan.expires_at <= datetime.now(timezone.utc)
        ):
            raise HTTPException(
                status_code=409,
                detail="This prescription scan is unavailable. Scan it again and keep consent enabled.",
            )
    order_items = []
    requires_review = prescription_scan is not None
    for line in body.items:
        medicine = medicine_map[line.medicine_id]
        if medicine.stock - _medicine_reserved_qty(medicine) < line.quantity:
            raise HTTPException(
                status_code=409,
                detail=f"{medicine.name} does not have enough stock for this request.",
            )
        requires_review = requires_review or medicine.prescription_required
        order_items.append(
            {
                "medicine_id": medicine.id,
                "name": medicine.name,
                "quantity": line.quantity,
                "unit_price": str(medicine.price),
                "prescription_required": medicine.prescription_required,
                "storage_type": getattr(medicine, "storage_type", None),
                "requested_days_supply": line.requested_days_supply,
                "refill_reminder_days_before": line.refill_reminder_days_before,
            }
        )
    order = OnlineOrder(
        owner_id=store.id,
        customer_uid=user.actor_uid or user.uid,
        customer_email=user.email,
        store_name=store.store_name,
        region=store.region or body.region,
        customer_name=body.customer_name,
        customer_phone=body.customer_phone,
        delivery_address=body.delivery_address,
        fulfillment_preference=body.fulfillment_preference,
        requested_fulfillment_window=body.requested_fulfillment_window,
        region_postal_code=store.postal_code or body.region_postal_code or "",
        items=[] if prescription_scan is not None else order_items,
        status="requested",
        requires_pharmacist_review=requires_review,
        customer_notice_version="2026-11-09-v1",
        family_profile_id=body.family_profile_id,
    )
    db.add(order)
    db.flush()
    if prescription_scan is not None:
        prescription_scan.order = order
        prescription_scan.review_status = "submitted"
        _, prescription_scan.encrypted_order_items = encrypt_json(
            order_items,
            _prescription_aad(prescription_scan, "order-items"),
            prescription_scan.encryption_key_version,
        )
    db.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": store.id},
    )
    _audit(db, store.id, user.actor_uid or user.uid, "online_order.requested", "online_orders", 1)
    if prescription_scan is not None:
        _audit_customer_event(
            db,
            user,
            "prescription_scan.submitted",
            "prescription_scan",
            str(prescription_scan.id),
            owner_id=store.id,
            subject_uid=prescription_scan.customer_uid,
        )
    order_response = _jsonable_order(order)
    db.commit()
    notification_status = _send_order_notification(store.notification_email or store.contact_email)
    whatsapp_notification_status = _send_customer_whatsapp_order_update(
        db, order.customer_uid, getattr(user, "phone_number", None)
    )
    return {
        "order": order_response,
        "notification_status": notification_status,
        "whatsapp_notification_status": whatsapp_notification_status,
        "message": "Request submitted. The pharmacist must review availability and any prescription before confirming. No payment or delivery is scheduled yet.",
    }


@app.post("/api/public/sourcing-requests", status_code=status.HTTP_201_CREATED)
def create_sourcing_request(
    body: SourcingOrderInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This store is not accepting online requests.")
    if (
        (store.region or "").casefold() != body.region.casefold()
        or (
            body.region_postal_code is not None
            and store.postal_code != body.region_postal_code
        )
    ):
        raise HTTPException(status_code=422, detail="The selected pharmacy is outside your chosen region.")
    order = OnlineOrder(
        owner_id=store.id,
        customer_uid=user.actor_uid or user.uid,
        customer_email=user.email,
        store_name=store.store_name,
        region=store.region or body.region,
        customer_name=body.customer_name,
        customer_phone=body.customer_phone,
        delivery_address=body.delivery_address,
        region_postal_code=store.postal_code or body.region_postal_code or "",
        items=[],
        sourcing_medicine_name=body.medicine_name,
        sourcing_quantity=body.quantity,
        screenshot_data=body.screenshot_data,
        status="requested",
        requires_pharmacist_review=True,
        customer_notice_version="2026-11-09-v1",
    )
    db.add(order)
    db.flush()
    db.execute(
        text("select set_config('app.user_id', :user_id, true)"),
        {"user_id": store.id},
    )
    _audit(db, store.id, user.actor_uid or user.uid, "online_order.sourcing_requested", "online_orders", 1)
    order_response = _jsonable_order(order)
    db.commit()
    notification_status = _send_order_notification(store.notification_email or store.contact_email)
    whatsapp_notification_status = _send_customer_whatsapp_order_update(
        db, order.customer_uid, getattr(user, "phone_number", None)
    )
    return {
        "order": order_response,
        "notification_status": notification_status,
        "whatsapp_notification_status": whatsapp_notification_status,
        "message": "Sourcing request sent to the pharmacy. A pharmacist must confirm availability, suitability, delivery, and final price before issuing a bill.",
    }


@app.get("/api/customer/orders")
def list_customer_orders(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    orders = db.scalars(
        select(OnlineOrder)
        .where(OnlineOrder.customer_uid == (user.actor_uid or user.uid))
        .order_by(OnlineOrder.created_at.desc())
        .limit(100)
    ).all()
    return [_jsonable_order(order) for order in orders]


@app.post("/api/customer/orders/{order_id}/reorder-check")
def check_customer_order_reorder(
    order_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    order = db.scalar(
        select(OnlineOrder).where(
            OnlineOrder.id == order_id,
            OnlineOrder.customer_uid == (user.actor_uid or user.uid),
        )
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Completed customer order not found.")
    if order.status != "completed":
        raise HTTPException(status_code=409, detail="Only completed requests can be reordered.")

    store = db.get(Store, order.owner_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=409, detail="This pharmacy is no longer accepting public requests.")

    previous_items = _order_items(order)
    if not isinstance(previous_items, list) or not previous_items:
        raise HTTPException(status_code=409, detail="This completed request has no reorderable listed items.")
    requested_lines = []
    for item in previous_items:
        if not isinstance(item, dict):
            continue
        medicine_id = item.get("medicine_id")
        quantity = item.get("quantity")
        if (
            isinstance(medicine_id, bool)
            or not isinstance(medicine_id, int)
            or medicine_id <= 0
            or isinstance(quantity, bool)
            or not isinstance(quantity, int)
            or not 1 <= quantity <= 20
        ):
            continue
        requested_lines.append((medicine_id, quantity, str(item.get("name") or "Previous item")))
    if not requested_lines:
        raise HTTPException(status_code=409, detail="This completed request has no current catalog item identifiers.")

    medicine_ids = {medicine_id for medicine_id, _, _ in requested_lines}
    medicines = db.scalars(
        select(Medicine).where(
            Medicine.owner_id == store.id,
            Medicine.public_listed.is_(True),
            Medicine.id.in_(medicine_ids),
        )
    ).all()
    current_by_id = {medicine.id: medicine for medicine in medicines}
    result_items = []
    for medicine_id, quantity, previous_name in requested_lines:
        medicine = current_by_id.get(medicine_id)
        if medicine is None:
            result_items.append(
                {
                    "medicine_id": medicine_id,
                    "name": previous_name,
                    "quantity": quantity,
                    "available": False,
                    "reason": "No longer listed by this pharmacy.",
                }
            )
            continue

        enough_stock = medicine.stock - _medicine_reserved_qty(medicine) >= quantity
        requires_pharmacist_review = bool(medicine.prescription_required)
        available = enough_stock and not requires_pharmacist_review
        result_items.append(
            {
                "medicine_id": int(medicine.id),
                "name": medicine.name,
                "generic": medicine.generic,
                "brand": medicine.brand,
                "strength": medicine.strength,
                "dosage_form": medicine.dosage_form,
                "route": medicine.route,
                "storage_type": getattr(medicine, "storage_type", None),
                "company": medicine.company,
                "category": medicine.category,
                "price": str(medicine.price),
                "quantity": quantity,
                "available": available,
                "prescription_required": medicine.prescription_required,
                "reason": (
                    "A new pharmacist review is required for this prescription item."
                    if requires_pharmacist_review
                    else None if enough_stock else "Current stock is below the previous quantity."
                ),
            }
        )

    return {
        "store": {
            "id": store.id,
            "name": store.store_name,
            "region": store.region or "",
            "address": store.store_address or "",
            "postal_code": store.postal_code or "",
        },
        "items": result_items,
        "stock_checked_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/orders")
def list_store_orders(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    orders = db.scalars(
        select(OnlineOrder)
        .where(OnlineOrder.owner_id == user.uid)
        .order_by(OnlineOrder.created_at.desc())
        .limit(250)
    ).all()
    return [_jsonable_order(order) for order in orders]


@app.get("/api/orders/{order_id}/screenshot")
def get_store_order_screenshot(
    order_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, str]:
    order = db.scalar(
        select(OnlineOrder).where(
            OnlineOrder.owner_id == user.uid,
            OnlineOrder.id == order_id,
        )
    )
    if order is None or not order.screenshot_data:
        raise HTTPException(status_code=404, detail="Order screenshot not found.")
    return {"screenshot_data": order.screenshot_data}


@app.post("/api/orders/{order_id}/pharmacist-approve")
def pharmacist_approve_order(
    order_id: int,
    body: PharmacistApprovalInput,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    if user.role not in {"owner", "staff"}:
        raise HTTPException(status_code=403, detail="A store pharmacist or authorized store account is required.")

    order = db.scalar(
        select(OnlineOrder)
        .where(OnlineOrder.owner_id == user.uid, OnlineOrder.id == order_id)
        .with_for_update()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order request not found.")
    if order.clinical_guardrail_status not in {"FLAGGED_PHARMACIST_REVIEW", "PENDING_CHECK"}:
        if order.clinical_guardrail_status == "APPROVED":
            return _jsonable_order(order)
        raise HTTPException(
            status_code=409,
            detail=f"Clinical guardrail state {order.clinical_guardrail_status} cannot be approved.",
        )

    verification = {
        "pharmacist_uid": user.actor_uid or user.uid,
        "pharmacist_name": body.pharmacist_name,
        "state_council_registration": body.state_council_registration,
        "clinical_rationale": body.clinical_rationale,
    }
    order.clinical_guardrail_status = "APPROVED"
    order.pharmacist_verified_by = json.dumps(verification, ensure_ascii=False)
    order.requires_pharmacist_review = False
    order.updated_at = datetime.now(timezone.utc)
    _audit(
        db,
        user.uid,
        user.actor_uid or user.uid,
        "online_order.pharmacist_approved",
        "online_orders",
        1,
    )
    db.flush()
    response = _jsonable_order(order)
    response["clinical_guardrail_status"] = "APPROVED"
    response["pharmacist_verified_by"] = verification
    db.commit()
    return response


@app.patch("/api/orders/{order_id}")
def update_store_order(
    order_id: int,
    body: OrderStatusInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    order = db.scalar(
        select(OnlineOrder)
        .where(OnlineOrder.owner_id == user.uid, OnlineOrder.id == order_id)
        .with_for_update()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order request not found.")
    prescription_scan = getattr(order, "prescription_scan", None)
    if prescription_scan is not None:
        require_feature("prescription_scan")
        require_synthetic_test_identity(user)
    if (
        prescription_scan is not None
        and prescription_scan.review_status in {"expired", "deleted"}
        and body.status != "declined"
    ):
        raise HTTPException(
            status_code=409,
            detail="The prescription photo is unavailable. Decline this request and ask the customer to submit a new scan.",
        )
    _validate_order_transition(order, body.status, body.pharmacist_review_completed)
    store = db.get(Store, user.uid)
    if store is None:
        raise HTTPException(status_code=404, detail="Store profile not found.")
    if body.status == "confirmed":
        order.bill = _build_order_bill(order, store, body)
        if body.pharmacist_review_completed:
            order.requires_pharmacist_review = False
            if prescription_scan is not None:
                _, prescription_scan.encrypted_bill = encrypt_json(
                    order.bill,
                    _prescription_aad(prescription_scan, "bill"),
                    prescription_scan.encryption_key_version,
                )
                order.bill = None
    if order.stock_reserved and body.status in {"declined", "completed"}:
        for item in _order_items(order):
            try:
                medicine_id = int(item.get("drug_id", item.get("medicine_id")))
                quantity = int(item.get("quantity"))
            except (AttributeError, TypeError, ValueError) as error:
                raise HTTPException(
                    status_code=409,
                    detail="Reserved order items could not be verified; the order status was not changed.",
                ) from error
            if medicine_id <= 0 or quantity <= 0:
                raise HTTPException(
                    status_code=409,
                    detail="Reserved order items could not be verified; the order status was not changed.",
                )
            stock_update = db.execute(
                text(
                    """
                    UPDATE medicines
                    SET reserved_qty = reserved_qty - :quantity,
                        stock = CASE
                            WHEN :consume_stock THEN stock - :quantity
                            ELSE stock
                        END
                    WHERE id = :medicine_id
                      AND owner_id = :owner_id
                      AND reserved_qty >= :quantity
                      AND (NOT :consume_stock OR stock >= :quantity)
                    """
                ),
                {
                    "quantity": quantity,
                    "medicine_id": medicine_id,
                    "owner_id": user.uid,
                    "consume_stock": body.status == "completed",
                },
            )
            if stock_update.rowcount != 1:
                raise HTTPException(
                    status_code=409,
                    detail="Reserved stock could not be reconciled; the order status was not changed.",
                )
        order.stock_reserved = False
    if prescription_scan is not None:
        if body.status == "reviewing":
            prescription_scan.review_status = "in_review"
        elif body.status in {"confirmed", "declined"}:
            prescription_scan.review_status = (
                "reviewed" if body.status == "confirmed" else "rejected"
            )
            prescription_scan.encrypted_image = None
            prescription_scan.reviewed_at = datetime.now(timezone.utc)
            _audit_customer_event(
                db,
                user,
                f"prescription_scan.{prescription_scan.review_status}",
                "prescription_scan",
                str(prescription_scan.id),
                owner_id=prescription_scan.owner_id,
                subject_uid=prescription_scan.customer_uid,
            )
    order.status = body.status
    order.updated_at = datetime.now(timezone.utc)
    _audit(db, user.uid, user.actor_uid or user.uid, f"online_order.{body.status}", "online_orders", 1)
    order_response = _jsonable_order(order)
    db.commit()
    order_response["whatsapp_notification_status"] = (
        _send_customer_whatsapp_order_update(db, order.customer_uid)
    )
    if feature_enabled("push_notifications"):
        try:
            delivered_count = send_customer_notification(
                db,
                order.customer_uid,
                "order_update",
                order_id=order.id,
                owner_uid=user.uid,
            )
        except ProviderUnavailable as error:
            logger.warning("Order push notification failed: %s", error)
            order_response["push_notification_status"] = "failed"
            order_response["push_notification_error"] = str(error)
        else:
            order_response["push_notification_status"] = (
                "sent" if delivered_count else "no_active_devices"
            )
    else:
        order_response["push_notification_status"] = "disabled"
    return order_response


@app.get("/api/customer/chat")
def list_customer_chat(
    store_id: str,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    messages = db.scalars(
        select(StoreChatMessage)
        .where(
            StoreChatMessage.owner_id == store_id,
            StoreChatMessage.customer_uid == (user.actor_uid or user.uid),
        )
        .order_by(StoreChatMessage.created_at)
        .limit(500)
    ).all()
    return [
        {
            "id": item.id,
            "thread_id": item.thread_id,
            "sender": item.sender,
            "body": field_encryptor.decrypt_field(item.body),
            "created_at": item.created_at.isoformat(),
        }
        for item in messages
    ]


@app.post("/api/ai/scan-prescription")
def scan_prescription(
    body: PrescriptionScanInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    consent = db.get(CustomerConsent, (user.uid, "prescription_scan"))
    if consent is None or not consent.consented:
        raise HTTPException(
            status_code=403,
            detail="Explicit prescription-scan consent is required before upload.",
        )
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")
    match = re.fullmatch(
        r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})",
        body.image_data,
    )
    if match is None:
        raise HTTPException(status_code=422, detail="Attach a valid prescription photo.")
    image = base64.b64decode(match.group(2), validate=True)
    media_type = f"image/{match.group(1)}"
    try:
        key_version = validate_keyring()
    except PrescriptionEncryptionError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    scan = PrescriptionScan(
        owner_id=store.id,
        customer_uid=user.actor_uid or user.uid,
        media_type=media_type,
        encryption_key_version=key_version,
        expires_at=datetime.now(timezone.utc) + timedelta(days=30),
    )
    db.add(scan)
    db.flush()
    aad_image = _prescription_aad(scan, "image")
    actual_key_version, scan.encrypted_image = encrypt_bytes(image, aad_image)
    if actual_key_version != key_version:
        raise HTTPException(status_code=503, detail="Prescription encryption key changed during upload.")
    if not synthetic_test_environment() and (
        os.environ.get("ANTHROPIC_API_KEY")
        or os.environ.get("ANTHROPIC_API_KEY_FILE")
    ):
        try:
            extracted = extract_prescription_image(image, media_type)
            scan.extracted_medicines = [
                medicine.model_dump(mode="json")
                for medicine in extracted.medicines
            ]
            low_confidence = [
                medicine.model_dump(mode="json")
                for medicine in extracted.medicines
                if medicine.confidence < 0.5
            ]
            scan.confidence_summary = {
                "low_confidence_count": len(low_confidence),
                "unreadable_parts": extracted.unreadable_parts,
            }
        except PrescriptionExtractError:
            scan.extracted_medicines = []
            scan.confidence_summary = {
                "low_confidence_count": 0,
                "unreadable_parts": ["AI extraction unavailable; pharmacist must review the photo."],
            }
    else:
        scan.extracted_medicines = []
        scan.confidence_summary = {
            "low_confidence_count": 0,
            "unreadable_parts": ["Claude extraction is disabled; pharmacist must review the photo."],
        }
    _audit_customer_event(
        db,
        user,
        "prescription_scan.uploaded",
        "prescription_scan",
        str(scan.id),
        owner_id=store.id,
        subject_uid=scan.customer_uid,
    )
    db.commit()
    return {
        "scan_id": scan.id,
        "expires_at": scan.expires_at.isoformat(),
        "status": scan.review_status,
        "mock_only": True,
        "disclaimer": "Guidance only, not medical advice.",
        "message": (
            "Synthetic test upload only. No pharmacist credential was verified, "
            "and this record cannot authorize dispensing."
        ),
    }


@app.get("/api/customer/prescription-scans/{scan_id}")
def get_customer_prescription_scan(
    scan_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scan = db.scalar(
        select(PrescriptionScan).where(
            PrescriptionScan.id == scan_id,
            PrescriptionScan.customer_uid == (user.actor_uid or user.uid),
        )
    )
    if scan is None or scan.encrypted_image is None or scan.review_status in {"deleted", "expired"}:
        raise HTTPException(status_code=404, detail="Prescription scan is no longer available.")
    try:
        image = decrypt_bytes(
            scan.encrypted_image,
            _prescription_aad(scan, "image"),
            scan.encryption_key_version,
        )
    except PrescriptionEncryptionError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    _audit_customer_event(
        db,
        user,
        "prescription_scan.viewed",
        "prescription_scan",
        str(scan.id),
        owner_id=scan.owner_id,
        subject_uid=scan.customer_uid,
    )
    db.commit()
    return {
        "scan_id": scan.id,
        "expires_at": scan.expires_at.isoformat(),
        "status": scan.review_status,
        "image_data": f"data:{scan.media_type};base64,{base64.b64encode(image).decode('ascii')}",
    }


@app.delete("/api/customer/prescription-scans/{scan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_customer_prescription_scan(
    scan_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> Response:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scan = db.scalar(
        select(PrescriptionScan).where(
            PrescriptionScan.id == scan_id,
            PrescriptionScan.customer_uid == (user.actor_uid or user.uid),
        )
    )
    if scan is None:
        raise HTTPException(status_code=404, detail="Prescription scan not found.")
    if scan.order_id is not None:
        raise HTTPException(
            status_code=409,
            detail="This scan is attached to an order. Contact the pharmacy to cancel the request.",
        )
    _audit_customer_event(
        db,
        user,
        "prescription_scan.deleted_by_customer",
        "prescription_scan",
        str(scan.id),
        subject_uid=scan.customer_uid,
    )
    db.delete(scan)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/prescription-reviews")
def list_prescription_reviews(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scans = db.scalars(
        select(PrescriptionScan)
        .where(
            PrescriptionScan.owner_id == user.uid,
            PrescriptionScan.review_status.in_(["submitted", "in_review"]),
        )
        .order_by(PrescriptionScan.uploaded_at.asc())
        .limit(250)
    ).all()
    result = []
    for scan in scans:
        order = db.get(OnlineOrder, scan.order_id) if scan.order_id is not None else None
        medicines = db.scalars(
            select(Medicine).where(
                Medicine.owner_id == user.uid,
                Medicine.public_listed.is_(True),
            )
        ).all()
        medicine_map = {medicine.name.casefold(): medicine for medicine in medicines}
        stock_flags = []
        for extracted in scan.extracted_medicines or []:
            name = str(extracted.get("medicine") or "").strip().casefold()
            matched = medicine_map.get(name)
            if matched is None:
                stock_flags.append({
                    "medicine": extracted.get("medicine"),
                    "status": "No data found",
                })
            elif matched.stock <= 0:
                stock_flags.append({"medicine": matched.name, "status": "Out of stock"})
            elif matched.stock <= 2:
                stock_flags.append({"medicine": matched.name, "status": "Low stock"})
            else:
                stock_flags.append({"medicine": matched.name, "status": "In stock"})
        scan.stock_flags = stock_flags
        allergy_flags = []
        if order is not None and order.family_profile_id is not None:
            profile = db.get(FamilyProfile, order.family_profile_id)
            if profile is not None and profile.subject_uid == (scan.customer_uid):
                terms = _family_profile_allergy_terms(profile)
                requested_names = " ".join(
                    str(item.get("name") or "")
                    for item in (_order_items(order) if order is not None else [])
                ).casefold()
                allergy_flags = [
                    {"allergy": term, "status": "Review"}
                    for term in terms
                    if term in requested_names
                ]
        scan.allergy_flags = allergy_flags
        scan.interaction_flags = [
            {
                "status": "No data found",
                "message": "Licensed interaction database is not configured.",
            }
        ] if len(_order_items(order) if order is not None else []) > 1 else []
        result.append({
            "scan_id": scan.id,
            "order_id": scan.order_id,
            "status": scan.review_status,
            "uploaded_at": scan.uploaded_at.isoformat(),
            "extracted_medicines": scan.extracted_medicines or [],
            "confidence_summary": scan.confidence_summary or {"low_confidence_count": 0, "unreadable_parts": []},
            "allergy_flags": allergy_flags,
            "interaction_flags": scan.interaction_flags or [],
            "stock_flags": stock_flags,
            "review_decision": scan.review_decision,
            "customer_items": _order_items(order) if order is not None else [],
        })
    db.commit()
    return result


@app.patch("/api/prescription-reviews/{scan_id}")
def decide_prescription_review(
    scan_id: int,
    body: PrescriptionReviewDecisionInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scan = db.scalar(
        select(PrescriptionScan)
        .where(
            PrescriptionScan.id == scan_id,
            PrescriptionScan.owner_id == user.uid,
        )
        .with_for_update()
    )
    if scan is None:
        raise HTTPException(status_code=404, detail="Prescription review not found.")
    if scan.review_status not in {"submitted", "in_review"}:
        raise HTTPException(status_code=409, detail="This prescription review is already decided.")
    if body.decision == "edit":
        if body.extracted_medicines is not None:
            scan.extracted_medicines = body.extracted_medicines
            scan.confidence_summary = {
                "low_confidence_count": sum(
                    1
                    for line in body.extracted_medicines
                    if isinstance(line.get("confidence"), (int, float)) and line["confidence"] < 0.5
                ),
                "unreadable_parts": [],
            }
        scan.review_status = "in_review"
        scan.review_decision = "edit"
    else:
        scan.review_decision = "approved" if body.decision == "approve" else "rejected"
        scan.review_status = "reviewed" if body.decision == "approve" else "rejected"
        scan.reviewed_by = user.actor_uid or user.uid
        scan.reviewed_at = datetime.now(timezone.utc)
        scan.encrypted_image = None
        if scan.order_id is not None:
            order = db.get(OnlineOrder, scan.order_id)
            if order is not None:
                if body.decision == "approve":
                    order.status = "reviewing"
                    order.requires_pharmacist_review = True
                else:
                    order.status = "declined"
    _audit_customer_event(
        db,
        user,
        f"prescription_review.{scan.review_decision}",
        "prescription_scan",
        str(scan.id),
        owner_id=scan.owner_id,
        subject_uid=scan.customer_uid,
    )
    db.commit()
    return {
        "scan_id": scan.id,
        "status": scan.review_status,
        "decision": scan.review_decision,
        "reviewed_by": scan.reviewed_by,
    }


@app.get("/api/orders/{order_id}/prescription")
def get_store_order_prescription(
    order_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, str]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scan = db.scalar(
        select(PrescriptionScan).where(
            PrescriptionScan.owner_id == user.uid,
            PrescriptionScan.order_id == order_id,
        )
    )
    if scan is None or scan.encrypted_image is None:
        raise HTTPException(status_code=404, detail="Prescription photo is unavailable.")
    try:
        image = decrypt_bytes(
            scan.encrypted_image,
            _prescription_aad(scan, "image"),
            scan.encryption_key_version,
        )
    except PrescriptionEncryptionError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    _audit_customer_event(
        db,
        user,
        "prescription_scan.viewed_by_pharmacist",
        "prescription_scan",
        str(scan.id),
        owner_id=scan.owner_id,
        subject_uid=scan.customer_uid,
    )
    db.commit()
    return {
        "image_data": f"data:{scan.media_type};base64,{base64.b64encode(image).decode('ascii')}",
        "media_type": scan.media_type,
    }


@app.get("/api/orders/{order_id}/prescription-audit")
def get_store_prescription_audit(
    order_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    scan = db.scalar(
        select(PrescriptionScan).where(
            PrescriptionScan.owner_id == user.uid,
            PrescriptionScan.order_id == order_id,
        )
    )
    if scan is None:
        raise HTTPException(status_code=404, detail="Prescription review record not found.")
    events = db.scalars(
        select(CustomerAuditEvent)
        .where(
            CustomerAuditEvent.owner_id == user.uid,
            CustomerAuditEvent.resource_type == "prescription_scan",
            CustomerAuditEvent.resource_id == str(scan.id),
        )
        .order_by(CustomerAuditEvent.created_at.desc())
        .limit(50)
    ).all()
    return [
        {
            "event": event.event_type,
            "actor": event.actor_uid,
            "created_at": event.created_at.isoformat(),
        }
        for event in events
    ]


@app.put("/api/orders/{order_id}/prescription-items")
def edit_store_prescription_order(
    order_id: int,
    body: PrescriptionOrderEditInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    require_feature("prescription_scan")
    require_synthetic_test_identity(user)
    order = db.scalar(
        select(OnlineOrder)
        .where(OnlineOrder.owner_id == user.uid, OnlineOrder.id == order_id)
        .with_for_update()
    )
    if order is None or order.status != "reviewing":
        raise HTTPException(status_code=409, detail="Only an order under review can be edited.")
    scan = getattr(order, "prescription_scan", None)
    if (
        scan is None
        or scan.review_status not in {"submitted", "in_review"}
    ):
        raise HTTPException(status_code=409, detail="This prescription can no longer be edited.")
    item_ids = [line.medicine_id for line in body.items]
    if len(set(item_ids)) != len(item_ids):
        raise HTTPException(status_code=422, detail="Each medicine can only appear once.")
    existing_item_ids = {item["medicine_id"] for item in _order_items(order)}
    if not set(item_ids).issubset(existing_item_ids):
        raise HTTPException(status_code=422, detail="Only medicines from the submitted request can be edited.")
    public_medicines = db.scalars(
        select(Medicine).where(
            Medicine.owner_id == user.uid,
            Medicine.public_listed.is_(True),
            Medicine.id.in_(item_ids),
        )
    ).all()
    medicine_map = {medicine.id: medicine for medicine in public_medicines}
    if len(medicine_map) != len(item_ids):
        raise HTTPException(status_code=422, detail="Only currently listed products can be used.")
    order_items = []
    for line in body.items:
        medicine = medicine_map[line.medicine_id]
        order_items.append(
            {
                "medicine_id": medicine.id,
                "name": medicine.name,
                "quantity": line.quantity,
                "unit_price": str(medicine.price),
                "prescription_required": medicine.prescription_required,
            }
        )
    _, scan.encrypted_order_items = encrypt_json(
        order_items,
        _prescription_aad(scan, "order-items"),
        scan.encryption_key_version,
    )
    order.items = []
    order.updated_at = datetime.now(timezone.utc)
    _audit_customer_event(
        db,
        user,
        "prescription_scan.edited",
        "prescription_scan",
        str(scan.id),
        owner_id=scan.owner_id,
        subject_uid=scan.customer_uid,
    )
    _audit(db, user.uid, user.actor_uid or user.uid, "prescription_scan.edited", "prescription_scans", 1)
    db.commit()
    return _jsonable_order(order)


def _dose_status(scheduled_time: str, now: datetime, taken_today: bool) -> str:
    if taken_today:
        return "Taken"
    scheduled_hour, scheduled_minute = (int(part) for part in scheduled_time.split(":", 1))
    scheduled_minutes = scheduled_hour * 60 + scheduled_minute
    current_minutes = now.hour * 60 + now.minute
    return "Due now" if current_minutes >= scheduled_minutes else "Upcoming"


def _estimate_refill_days(quantity_remaining: int, daily_schedules: int) -> int:
    if quantity_remaining <= 0 or daily_schedules <= 0:
        return 0
    return max(0, quantity_remaining // daily_schedules)


def _numeric_status(value: str | None, reference_range: str | None) -> str | None:
    if not value or not reference_range:
        return None
    numeric = re.search(r"-?(?:\d+(?:\.\d*)?|\.\d+)", value)
    if numeric is None:
        return None
    number = float(numeric.group(0))
    normalized = reference_range.replace("–", "-").replace("—", "-").strip()
    separator_match = re.search(r"(?<!^)(?<![eE])-(?!-)", normalized)
    if separator_match:
        low_text = normalized[: separator_match.start()].strip()
        high_text = normalized[separator_match.end():].strip()
        low_match = re.search(r"-?(?:\d+(?:\.\d*)?|\.\d+)", low_text)
        high_match = re.search(r"-?(?:\d+(?:\.\d*)?|\.\d+)", high_text)
        if low_match and high_match:
            low, high = float(low_match.group(0)), float(high_match.group(0))
            if number < low:
                return "below"
            if number > high:
                return "above"
            return "in_range"
    bounds = re.findall(r"-?(?:\d+(?:\.\d*)?|\.\d+)", normalized)
    if len(bounds) >= 2:
        low, high = float(bounds[0]), float(bounds[1])
        if number < low:
            return "below"
        if number > high:
            return "above"
        return "in_range"
    if normalized.startswith("<") and len(bounds) == 1:
        return "above" if number >= float(bounds[0]) else "in_range"
    if normalized.startswith(">") and len(bounds) == 1:
        return "below" if number <= float(bounds[0]) else "in_range"
    return None


@app.post("/api/medical-reports/capture")
def capture_medical_report(
    body: ReportCaptureInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medical_reports")
    consent = db.get(CustomerConsent, (user.uid, "medical_reports"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit medical-report consent is required.")
    match = re.fullmatch(
        r"data:(image/png|image/jpeg|image/webp|application/pdf);base64,"
        r"([A-Za-z0-9+/]+={0,2})",
        body.file_data,
    )
    if match is None:
        raise HTTPException(status_code=422, detail="Use a PNG, JPEG, WebP, or PDF report file.")
    try:
        file_bytes = base64.b64decode(match.group(2), validate=True)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="The report file could not be decoded.") from error
    if not file_bytes or len(file_bytes) > 8_000_000:
        raise HTTPException(status_code=422, detail="Report files must be smaller than 8 MB.")
    media_type = match.group(1)
    try:
        extracted = extract_report(file_bytes, media_type)
    except ReportAIError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    if extracted.error == "not_a_medical_report":
        return {"error": "not_a_medical_report"}
    _audit_customer_event(
        db,
        user,
        "medical_report.captured_not_saved",
        "medical_report",
        None,
        subject_uid=user.uid,
    )
    db.commit()
    sections = [
        {
            "name": section.name,
            "tests": [
                {
                    "name": test.name,
                    "value": test.value,
                    "unit": test.unit,
                    "reference_range": test.reference_range,
                    "flag_printed_on_report": test.flag_printed_on_report,
                    "confidence": test.confidence,
                    "status": _numeric_status(test.value, test.reference_range),
                }
                for test in section.tests
            ],
        }
        for section in extracted.sections
    ]
    return {
        "patient_name": extracted.patient_name,
        "report_date": extracted.report_date,
        "lab_name": extracted.lab_name,
        "report_type": extracted.report_type,
        "sections": sections,
        "unreadable_parts": extracted.unreadable_parts,
        "saved": False,
    }


@app.post("/api/medical-reports/confirm")
def confirm_medical_report(
    body: ReportConfirmInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medical_reports")
    consent = db.get(CustomerConsent, (user.uid, "medical_reports"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit medical-report consent is required.")
    match = re.fullmatch(
        r"data:(image/png|image/jpeg|image/webp|application/pdf);base64,"
        r"([A-Za-z0-9+/]+={0,2})",
        body.file_data,
    )
    if match is None:
        raise HTTPException(status_code=422, detail="Use a PNG, JPEG, WebP, or PDF report file.")
    try:
        file_bytes = base64.b64decode(match.group(2), validate=True)
    except ValueError as error:
        raise HTTPException(status_code=422, detail="The report file could not be decoded.") from error
    try:
        key_version = validate_keyring()
    except PrescriptionEncryptionError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    report = MedicalReport(
        subject_uid=user.actor_uid or user.uid,
        status="reviewed",
        report_date=body.report_date,
        lab_name=body.lab_name,
        report_type=body.report_type,
        consent_notice_version="2026-12-09-v1",
        confirmed_at=datetime.now(timezone.utc),
        encryption_key_version=key_version,
    )
    db.add(report)
    db.flush()
    if body.patient_name:
        _, report.patient_name_encrypted = encrypt_bytes(
            body.patient_name.encode("utf-8"),
            f"medical-report:{report.id}:patient-name".encode("utf-8"),
        )
    aad = f"medical-report:{report.id}:page:1".encode("utf-8")
    _, encrypted_original = encrypt_bytes(file_bytes, aad)
    db.add(
        ReportPage(
            report_id=report.id,
            page_number=1,
            media_type=match.group(1),
            encryption_key_version=key_version,
            encrypted_original=encrypted_original,
        )
    )

    confirmed_tests = []
    section_map: dict[str, ReportSection] = {}
    for line in body.tests:
        section_name = (line.section_name or "").strip() or None
        section = None
        if section_name:
            section = section_map.get(section_name)
            if section is None:
                section = ReportSection(report_id=report.id, name=section_name)
                db.add(section)
                db.flush()
                section_map[section_name] = section
        status = _numeric_status(line.value, line.reference_range)
        test = ReportTest(
            report_id=report.id,
            section_id=section.id if section is not None else None,
            name=line.name,
            value=line.value,
            unit=line.unit,
            reference_range=line.reference_range,
            confidence=Decimal(str(line.confidence)).quantize(Decimal("0.01")),
            status=status,
        )
        db.add(test)
        db.flush()
        confirmed_tests.append(
            {
                "name": line.name or "Unnamed test",
                "value": line.value,
                "unit": line.unit,
                "reference_range": line.reference_range,
                "status": status,
            }
        )
    try:
        explained = explain_report(confirmed_tests)
    except ReportAIError as error:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(error)) from error
    report.summary = explained.summary
    for test in db.scalars(select(ReportTest).where(ReportTest.report_id == report.id)).all():
        explanation = next(
            (
                item
                for item in explained.tests
                if item.name == (test.name or "")
            ),
            None,
        )
        if explanation is not None:
            test.what_it_measures = explanation.what_it_measures
            test.outside_range = explanation.outside_range
            test.ask_the_doctor = explanation.ask_the_doctor
            test.critical = explanation.critical
    _audit_customer_event(
        db,
        user,
        "medical_report.confirmed",
        "medical_report",
        str(report.id),
        subject_uid=report.subject_uid,
    )
    db.commit()
    return {"report_id": report.id, "summary": report.summary}


@app.get("/api/medical-reports/{report_id}")
def get_medical_report(
    report_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medical_reports")
    report = db.scalar(
        select(MedicalReport).where(
            MedicalReport.id == report_id,
            MedicalReport.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    tests = db.scalars(
        select(ReportTest)
        .where(ReportTest.report_id == report.id)
        .order_by(ReportTest.id)
    ).all()
    sections = db.scalars(
        select(ReportSection)
        .where(ReportSection.report_id == report.id)
        .order_by(ReportSection.id)
    ).all()
    _audit_customer_event(
        db,
        user,
        "medical_report.viewed",
        "medical_report",
        str(report.id),
        subject_uid=report.subject_uid,
    )
    db.commit()
    return {
        "id": report.id,
        "status": report.status,
        "report_date": report.report_date,
        "lab_name": report.lab_name,
        "report_type": report.report_type,
        "summary": report.summary,
        "sections": [
            {
                "name": section.name,
                "tests": [
                    {
                        "name": test.name,
                        "value": test.value,
                        "unit": test.unit,
                        "reference_range": test.reference_range,
                        "status": test.status,
                        "what_it_measures": test.what_it_measures,
                        "outside_range": test.outside_range,
                        "ask_the_doctor": test.ask_the_doctor,
                        "critical": test.critical,
                    }
                    for test in tests
                    if test.section_id == section.id
                ],
            }
            for section in sections
        ],
        "tests": [
            {
                "name": test.name,
                "value": test.value,
                "unit": test.unit,
                "reference_range": test.reference_range,
                "status": test.status,
                "what_it_measures": test.what_it_measures,
                "outside_range": test.outside_range,
                "ask_the_doctor": test.ask_the_doctor,
                "critical": test.critical,
            }
            for test in tests
            if test.section_id is None
        ],
    }


@app.get("/api/medical-reports")
def list_medical_reports(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("medical_reports")
    reports = db.scalars(
        select(MedicalReport)
        .where(MedicalReport.subject_uid == (user.actor_uid or user.uid))
        .order_by(MedicalReport.created_at.desc())
        .limit(100)
    ).all()
    return [
        {
            "id": report.id,
            "status": report.status,
            "report_date": report.report_date,
            "lab_name": report.lab_name,
            "report_type": report.report_type,
            "summary": report.summary,
            "confirmed_at": report.confirmed_at.isoformat() if report.confirmed_at else None,
            "created_at": report.created_at.isoformat(),
        }
        for report in reports
    ]


@app.post("/api/safety/check-interactions")
def check_safety_interactions(
    body: SafetyInteractionCheckInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, object]:
    require_feature("interaction_checker")
    consent = db.get(CustomerConsent, (user.uid, "interaction_checker"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit interaction-check consent is required.")

    resolved_salts = [salt.strip() for salt in body.salts if salt.strip()]
    if body.medicine_ids:
        medicines = db.scalars(
            select(Medicine).where(Medicine.id.in_(body.medicine_ids), Medicine.public_listed.is_(True))
        ).all()
        resolved_salts.extend(
            medicine.generic or medicine.name
            for medicine in medicines
            if medicine.generic or medicine.name
        )
    resolved_salts = list(dict.fromkeys(resolved_salts))
    if len(resolved_salts) < 2 or len(resolved_salts) > 6:
        raise HTTPException(status_code=422, detail="Provide 2 to 6 medicines or salts.")

    drug_interactions = []
    for index, left in enumerate(resolved_salts):
        for right in resolved_salts[index + 1:]:
            row = db.execute(
                text("""
                    SELECT interaction_category, severity, clinical_guidance, source_reference
                    FROM clinical_interaction_graph
                    WHERE (LOWER(salt_a)=LOWER(:left) AND LOWER(salt_b)=LOWER(:right))
                       OR (LOWER(salt_a)=LOWER(:right) AND LOWER(salt_b)=LOWER(:left))
                    LIMIT 1
                """),
                {"left": left, "right": right},
            ).mappings().first()
            drug_interactions.append({
                "left": left,
                "right": right,
                "severity": str(row["severity"]).upper() if row else "NO_KNOWN_MATCH",
                "guidance": row["clinical_guidance"] if row else "No matching configured rule was found.",
                "source": row["source_reference"] if row else None,
            })

    lifestyle_alerts = evaluate_lifestyle_interactions(resolved_salts, [
        "Pregnancy / breastfeeding" if body.is_pregnant else "",
        "Kidney / eGFR" if body.patient_egfr is not None and body.patient_egfr < 60 else "",
    ])
    lifestyle_alerts = [alert for alert in lifestyle_alerts if alert["factor"]]
    return {
        "drug_interactions": drug_interactions,
        "lifestyle_alerts": lifestyle_alerts,
        "disclaimer": "Configured-rule screening only, not a licensed interaction-database clearance or medical advice.",
    }


@app.post("/api/interaction-check/live")
def check_live_medicine_interactions(
    body: LiveInteractionCheckInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("interaction_checker")
    consent = db.get(CustomerConsent, (user.uid, "interaction_checker"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit interaction-check consent is required.")

    pairs = []
    names = [unicodedata.normalize("NFKC", name).strip() for name in body.medicine_names]
    for index, left in enumerate(names):
        for right in names[index + 1:]:
            row = db.execute(
                text(
                    """
                    SELECT interaction_category, severity, clinical_guidance, source_reference
                    FROM clinical_interaction_graph
                    WHERE (LOWER(salt_a) = LOWER(:left) AND LOWER(salt_b) = LOWER(:right))
                       OR (LOWER(salt_a) = LOWER(:right) AND LOWER(salt_b) = LOWER(:left))
                    LIMIT 1
                    """
                ),
                {"left": left, "right": right},
            ).mappings().first()
            if row:
                pairs.append({
                    "left": left,
                    "right": right,
                    "status": str(row["severity"]).upper(),
                    "category": row["interaction_category"],
                    "guidance": row["clinical_guidance"],
                    "source": row["source_reference"],
                })
            else:
                pairs.append({
                    "left": left,
                    "right": right,
                    "status": "NO_KNOWN_MATCH",
                    "category": "DRUG_DRUG",
                    "guidance": "No matching rule was found in the configured clinical interaction table.",
                    "source": None,
                })

    return {
        "pairs": pairs,
        "lifestyle": evaluate_lifestyle_interactions(names, body.lifestyle_factors),
        "data_status": "CONFIGURED_RULES_ONLY",
        "disclaimer": "This is a screening aid, not a licensed interaction-database clearance or medical advice. Confirm medicines, doses, renal function, pregnancy/breastfeeding status, and all food/lifestyle factors with a pharmacist or doctor.",
    }


@app.post("/api/interaction-check")
def check_medicine_interactions(
    body: InteractionCheckInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("interaction_checker")
    consent = db.get(CustomerConsent, (user.uid, "interaction_checker"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit interaction-check consent is required.")
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")
    unique_ids = set(body.medicine_ids)
    if len(unique_ids) != len(body.medicine_ids):
        raise HTTPException(status_code=422, detail="Choose each medicine once.")
    medicines = db.scalars(
        select(Medicine).where(
            Medicine.owner_id == store.id,
            Medicine.id.in_(unique_ids),
            Medicine.public_listed.is_(True),
        )
    ).all()
    if len(medicines) != len(unique_ids):
        raise HTTPException(status_code=422, detail="One or more medicines are not in this pharmacy catalog.")
    return {
        "pairs": [
            {
                "left": medicines[index].name,
                "right": medicines[index + 1].name,
                "status": "No data found",
                "message": "A licensed drug-interaction database is not configured. This is not a safety clearance.",
            }
            for index in range(len(medicines) - 1)
        ],
        "why": "Pair names come only from this pharmacy’s public catalog.",
        "disclaimer": "Guidance only, not medical advice.",
    }


@app.get("/api/symptom-check/config")
def symptom_check_config() -> dict[str, Any]:
    require_feature("symptom_check")
    try:
        config = json.loads(
            (Path(__file__).resolve().parent / "symptom_check_config.json").read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=503, detail="Symptom check configuration is unavailable.") from error
    return {"questions": config["questions"]}


@app.post("/api/symptom-check")
def submit_symptom_check(
    body: SymptomCheckInput,
) -> dict[str, Any]:
    require_feature("symptom_check")
    try:
        config = json.loads(
            (Path(__file__).resolve().parent / "symptom_check_config.json").read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=503, detail="Symptom check configuration is unavailable.") from error
    lowered = body.text.casefold()
    if any(word in lowered for word in config["emergency_words"]):
        return {
            "emergency_stop": True,
            "reply": "Call emergency services now",
            "outcome": "Emergency",
        }
    if any(
        answer.casefold() in {"severe", "new confusion", "persistent vomiting"}
        for answer in body.answers.values()
    ):
        return {
            "emergency_stop": True,
            "reply": "Call emergency services now",
            "outcome": "Emergency",
        }
    support = body.answers.get("support")
    if support == "Talk to a pharmacist":
        return {"emergency_stop": False, "reply": "Talk to a pharmacist", "outcome": "Human handoff"}
    if support == "Book a doctor":
        return {"emergency_stop": False, "reply": "Consider contacting a doctor", "outcome": "Doctor"}
    return {
        "emergency_stop": False,
        "reply": "This is general self-care information only. If symptoms worsen or do not improve, contact a healthcare professional.",
        "outcome": "Self-care",
    }


@app.get("/api/family-profiles")
def list_family_profiles(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("family_profiles")
    rows = db.scalars(
        select(FamilyProfile)
        .where(FamilyProfile.subject_uid == (user.actor_uid or user.uid))
        .order_by(FamilyProfile.created_at)
    ).all()
    profiles = []
    for row in rows:
        name = row.name
        allergies = _family_profile_allergies(row)
        if row.encrypted_name:
            try:
                name = field_encryptor.decrypt_field(row.encrypted_name) or ""
            except (RuntimeError, ValueError, json.JSONDecodeError):
                name = "[Encrypted profile name]"
        profiles.append({
            "id": row.id,
            "name": name,
            "allergies": allergies,
            "conditions": row.conditions,
            "current_medicines": row.current_medicines,
            "relationship": row.relationship,
            "age_years": row.age_years,
            "biological_sex": row.biological_sex,
            "chronic_flags": row.chronic_flags,
        })
    return profiles


@app.post("/api/family-profiles", status_code=status.HTTP_201_CREATED)
def create_family_profile(
    body: FamilyProfileInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("family_profiles")
    row = FamilyProfile(
        subject_uid=user.actor_uid or user.uid,
        guardian_user_id=user.actor_uid or user.uid,
        name="",
        encrypted_name=field_encryptor.encrypt_field(body.name),
        allergies=[],
        encrypted_allergies=field_encryptor.encrypt_field(
            json.dumps(body.allergies, ensure_ascii=False)
        ),
        conditions=body.conditions,
        current_medicines=body.current_medicines,
        relationship=body.relationship,
        age_years=body.age_years,
        biological_sex=body.biological_sex,
        chronic_flags=body.chronic_flags,
    )
    db.add(row)
    db.commit()
    return {
        "id": row.id,
        "name": body.name,
        "allergies": body.allergies,
        "conditions": row.conditions,
        "current_medicines": row.current_medicines,
        "relationship": row.relationship,
        "age_years": row.age_years,
        "biological_sex": row.biological_sex,
        "chronic_flags": row.chronic_flags,
    }


@app.get("/api/health-readings")
def list_health_readings(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("health_tracker")
    rows = db.scalars(
        select(HealthReading)
        .where(HealthReading.subject_uid == (user.actor_uid or user.uid))
        .order_by(HealthReading.recorded_at.desc())
        .limit(365)
    ).all()
    return [{"id": row.id, "reading_type": row.reading_type, "value": row.value, "recorded_at": row.recorded_at.isoformat()} for row in rows]


@app.post("/api/health-readings", status_code=status.HTTP_201_CREATED)
def create_health_reading(
    body: HealthReadingInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("health_tracker")
    row = HealthReading(subject_uid=user.actor_uid or user.uid, reading_type=body.reading_type, value=body.value, recorded_at=body.recorded_at)
    db.add(row)
    db.commit()
    return {"id": row.id, "reading_type": row.reading_type, "value": row.value, "recorded_at": row.recorded_at.isoformat()}


def _cabinet_status(expiry_date: str, today: date) -> str:
    try:
        expiry = date.fromisoformat(expiry_date)
    except ValueError:
        return "Review"
    status_text = cabinet_expiry_status(expiry, today)
    return "Expires soon" if status_text == "Expiring soon" else status_text


@app.post("/api/agent/runs")
def start_agent_run(
    body: AgentRunInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("agent_platform")
    message = body.message.strip()
    if is_emergency_query(message):
        return {
            "route": "handoff",
            "confidence": 1.0,
            "status": "awaiting_human",
            "reply": "Call emergency services now",
            "trace_id": None,
            "specialists": ["intent_router", "emergency_safety"],
            "actions_taken": [],
        }
    consume_action_limit(user.uid, body.session_id)
    route = route_request(message)
    trace_id, span_id = new_trace()
    subject_uid = user.actor_uid or user.uid
    specialists = ["intent_router", "safety_gate"]
    sources: list[dict[str, Any]] = []
    order_summary: dict[str, Any] | None = None
    if _is_medical_advice_request(message) or route.route in {"clinical_safety", "pharmacist", "handoff"}:
        route.route = "handoff"
        route.confidence = max(route.confidence, 0.9)
        specialists.append("human_pharmacist_handoff")
        reply = "I can’t provide medical guidance. Contact a licensed pharmacist or clinician. If this may be an emergency, call local emergency services now."
    elif route.route in {"orders", "delivery"}:
        specialists.append("customer_scoped_order_status")
        order = db.scalar(
            select(OnlineOrder)
            .where(OnlineOrder.customer_uid == subject_uid)
            .order_by(OnlineOrder.created_at.desc())
            .limit(1)
        )
        if order is None:
            reply = "I couldn’t find a request on this account. Open My requests or contact the pharmacy that received it."
        else:
            order_summary = {
                "order_id": order.id,
                "status": order.status,
                "store_name": order.store_name,
                "updated_at": order.updated_at.isoformat(),
                "pharmacist_review_required": order.requires_pharmacist_review,
                "bill_available": bool(order.bill),
                "delivery_tracking_available": False,
            }
            reply = (
                f"Your latest pharmacy request is {order.status} at {order.store_name or 'the selected pharmacy'}. "
                "This app does not have live courier tracking or change the request."
            )
    elif route.route == "inventory":
        specialists.append("public_catalog_tool")
        reply = "I can search listed products and availability. Confirm current stock and strength with the pharmacy; I won’t recommend or choose a substitute."
    else:
        specialists.append("app_help_retrieval")
        retrieved = retrieve_support_documents(message, limit=2)
        sources = [
            {key: document[key] for key in ("source_id", "source", "section", "date", "version", "text", "score")}
            for document in retrieved
        ]
        if sources:
            reply = "App help: " + " ".join(source["text"] for source in sources)
        else:
            route.route = "handoff"
            route.confidence = min(route.confidence, 0.4)
            specialists.append("human_support_handoff")
            reply = "I couldn’t find a reliable answer. Contact customer support or the selected pharmacy."
    run = AgentRun(
        subject_uid=subject_uid,
        session_id=body.session_id,
        agent_name="orchestrator",
        status="awaiting_human" if route.route == "handoff" or route.confidence < 0.6 else "completed",
        route=route.route,
        trace_id=trace_id,
        span_id=span_id,
        model_name="deterministic-support-coordinator-v1",
        completed_at=datetime.now(timezone.utc)
        if route.route != "handoff" and route.confidence >= 0.6
        else None,
    )
    db.add(run)
    db.flush()
    db.commit()
    return {
        "run_id": run.id,
        "route": route.route,
        "confidence": route.confidence,
        "status": run.status,
        "reply": reply,
        "trace_id": trace_id,
        "specialists": specialists,
        "sources": sources,
        "order": order_summary,
        "actions_taken": ["read_customer_order_status"] if order_summary else [],
        "processing": "deterministic_coordinator_no_external_model",
    }


@app.get("/api/agent/mcp/tools")
def list_agent_mcp_tools(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
) -> dict[str, Any]:
    require_feature("agent_platform")
    return {
        "servers": [
            {
                "name": server,
                "tools": [
                    {
                        "name": name,
                        "tier": spec["tier"],
                        "description": spec["description"],
                        "available": (server, name) in IMPLEMENTED_MCP_TOOLS,
                    }
                    for name, spec in TOOLS[server].items()
                ],
            }
            for server in MCP_SERVERS
        ]
    }


@app.post("/mcp/{server}/tools/call")
def call_agent_mcp_tool(
    server: str,
    body: MCPToolCallInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("agent_platform")
    if server not in MCP_SERVERS:
        raise HTTPException(status_code=404, detail="Unknown MCP server.")
    tool = TOOLS[server].get(body.tool)
    if tool is None:
        raise HTTPException(status_code=404, detail="Unknown MCP tool.")
    if (server, body.tool) not in IMPLEMENTED_MCP_TOOLS:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="This tool is registered for planning but has no live provider integration yet.",
        )
    subject_uid = user.actor_uid or user.uid
    consume_action_limit(subject_uid, body.arguments.get("session_id", "default"))
    tier = tool["tier"]
    if tier == 3:
        raise HTTPException(
            status_code=403,
            detail="Sensitive tool calls require customer and pharmacist approval.",
        )
    if tier == 2:
        approved = body.arguments.get("customer_approved") is True
        if not approved:
            raise HTTPException(
                status_code=409,
                detail="This reversible tool call requires customer approval.",
            )
    if server == "catalog_inventory" and body.tool == "search":
        store_id = body.arguments.get("store_id")
        if not isinstance(store_id, str):
            raise HTTPException(status_code=422, detail="A store_id is required.")
        query = body.arguments.get("query", "")
        if not isinstance(query, str) or len(query) > 160:
            raise HTTPException(status_code=422, detail="A search query up to 160 characters is required.")
        store = db.get(Store, store_id)
        if not _public_storefront_is_available(store):
            raise HTTPException(status_code=404, detail="This pharmacy is not available.")
        medicines_query = select(Medicine).where(
            Medicine.owner_id == store_id,
            Medicine.public_listed.is_(True),
        )
        if query.strip():
            pattern = f"%{query.strip()}%"
            medicines_query = medicines_query.where(
                Medicine.name.ilike(pattern)
                | Medicine.generic.ilike(pattern)
                | Medicine.brand.ilike(pattern)
            )
        medicines = db.scalars(medicines_query.order_by(Medicine.name).limit(100)).all()
        output = {
            "products": [
                {"id": medicine.id, "name": medicine.name, "price": str(medicine.price), "stock": medicine.stock}
                for medicine in medicines
            ],
            "source": "catalog_inventory",
        }
    elif server == "orders" and body.tool == "get_status":
        order_id = body.arguments.get("order_id")
        if not isinstance(order_id, int) or isinstance(order_id, bool) or order_id < 1:
            raise HTTPException(status_code=422, detail="A valid order_id is required.")
        order = db.scalar(
            select(OnlineOrder).where(
                OnlineOrder.id == order_id,
                OnlineOrder.customer_uid == subject_uid,
            )
        )
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found.")
        output = {
            "order_id": order.id,
            "store_name": order.store_name,
            "status": order.status,
            "created_at": order.created_at.isoformat() if order.created_at else None,
            "updated_at": order.updated_at.isoformat() if order.updated_at else None,
            "pharmacist_review_required": order.requires_pharmacist_review,
            "bill_available": order.bill is not None,
            "payment_or_delivery_scheduled": False,
        }
    else:
        raise HTTPException(status_code=501, detail="This MCP tool is not available.")
    trace_id, _ = new_trace()
    db.add(
        AgentToolAudit(
            subject_uid=subject_uid,
            agent_name=body.arguments.get("agent_name", "orchestrator"),
            mcp_server=server,
            tool_name=body.tool,
            permission_tier=tier,
            input_payload=sanitize_audit_payload(body.arguments),
            output_payload=sanitize_audit_payload(output),
            approver_uid=user.actor_uid or user.uid if tier >= 2 else None,
            trace_id=trace_id,
            success=True,
        )
    )
    db.commit()
    return {"trace_id": trace_id, "result": output}


@app.post("/api/agent/workflows")
def create_agent_workflow(
    body: dict[str, Any],
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("agent_platform")
    session_id = str(body.get("session_id", "")).strip()
    if not session_id:
        raise HTTPException(status_code=422, detail="A session_id is required.")
    steps = body.get("steps")
    if not isinstance(steps, list) or not 1 <= len(steps) <= 20:
        raise HTTPException(status_code=422, detail="Provide between 1 and 20 plan steps.")
    trace_id, span_id = new_trace()
    run = AgentRun(
        subject_uid=user.actor_uid or user.uid,
        session_id=session_id,
        agent_name="orchestrator",
        status="awaiting_approval",
        route="concierge",
        trace_id=trace_id,
        span_id=span_id,
        model_name="claude-haiku-5-5",
    )
    db.add(run)
    db.flush()
    estimated = body.get("estimated_total")
    try:
        estimated_total = Decimal(str(estimated if estimated is not None else "0"))
    except Exception as error:
        raise HTTPException(status_code=422, detail="Estimated total is invalid.") from error
    if estimated_total < 0:
        raise HTTPException(status_code=422, detail="Estimated total cannot be negative.")
    workflow = AgentWorkflow(
        subject_uid=user.actor_uid or user.uid,
        run_id=run.id,
        status="awaiting_approval",
        plan={"steps": steps},
        estimated_total=estimated_total,
    )
    db.add(workflow)
    db.commit()
    return {
        "workflow_id": workflow.id,
        "run_id": run.id,
        "status": workflow.status,
        "plan": workflow.plan,
        "estimated_total": str(workflow.estimated_total),
        "trace_id": trace_id,
    }


@app.post("/api/agent/workflows/{workflow_id}/approve")
def approve_agent_workflow(
    workflow_id: int,
    body: WorkflowApprovalInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("agent_platform")
    workflow = db.scalar(
        select(AgentWorkflow)
        .where(
            AgentWorkflow.id == workflow_id,
            AgentWorkflow.subject_uid == (user.actor_uid or user.uid),
        )
        .with_for_update()
    )
    if workflow is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    if workflow.status != "awaiting_approval":
        raise HTTPException(status_code=409, detail="This workflow is no longer awaiting approval.")
    if any(step.get("tier") == 3 for step in workflow.plan.get("steps", [])):
        raise HTTPException(
            status_code=409,
            detail="Tier 3 steps require pharmacist approval in addition to customer approval.",
        )
    now = datetime.now(timezone.utc)
    workflow.status = "approved"
    workflow.customer_approved_at = now
    workflow.approver_uid = user.actor_uid or user.uid
    workflow.updated_at = now
    run = db.get(AgentRun, workflow.run_id)
    if run is not None:
        run.status = "approved"
        run.completed_at = now
    db.add(
        AgentToolAudit(
            subject_uid=workflow.subject_uid,
            run_id=workflow.run_id,
            agent_name="orchestrator",
            mcp_server="orders",
            tool_name="approve_workflow",
            permission_tier=2,
            input_payload={"workflow_id": workflow_id},
            output_payload={"approved": True},
            approver_uid=user.actor_uid or user.uid,
            trace_id=run.trace_id if run is not None else None,
            success=True,
        )
    )
    db.commit()
    return {"workflow_id": workflow.id, "status": workflow.status, "approved_by": "customer"}


@app.post("/api/availability-agent")
def run_availability_agent(
    body: AvailabilityQueryInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("availability_agent")
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")
    source = db.scalar(
        select(Medicine).where(
            Medicine.owner_id == body.store_id,
            Medicine.id == body.medicine_id,
            Medicine.public_listed.is_(True),
        )
    )
    if source is None:
        raise HTTPException(status_code=404, detail="The medicine is not currently listed.")
    return {
        "status": ["Done: checked listed product", "Substitute match not available"],
        "best_option": None,
        "alternatives": [],
        "message": "This catalog does not store verified strength, dosage form and route for safe substitute matching. Ask a pharmacist.",
        "substitute_matching_available": False,
        "back_in_stock_alert": source.stock == 0,
        "pharmacist_required": True,
    }


@app.post("/api/rag/answers")
def answer_with_sources(
    body: RagQueryInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("rag_answers")
    trace_id, _ = new_trace()
    if is_emergency_query(body.query):
        return {
            "answer": "This may be an emergency. Call your local emergency service now. Do not wait for an app reply.",
            "sources": [],
            "handoff": True,
            "handoff_reason": "emergency",
            "trace_id": trace_id,
        }
    if _is_medical_advice_request(body.query):
        return {
            "answer": "I can help with app use, pharmacy availability, and request status, but I cannot answer health or medicine questions. Ask the pharmacy to connect you with a licensed pharmacist, or contact a clinician.",
            "sources": [],
            "handoff": True,
            "handoff_reason": "clinical_question",
            "trace_id": trace_id,
        }

    additional_documents: list[dict[str, Any]] = []
    curated_sources = db.scalars(
        select(RagSource).where(
            RagSource.owner_id.is_(None),
            RagSource.verified.is_(True),
        )
    ).all()
    source_by_id = {source.id: source for source in curated_sources}
    if source_by_id:
        chunks = db.scalars(
            select(RagChunk)
            .where(RagChunk.source_id.in_(source_by_id))
            .order_by(RagChunk.created_at.desc())
            .limit(500)
        ).all()
        for chunk in chunks:
            source = source_by_id.get(chunk.source_id)
            if source is None:
                continue
            additional_documents.append({
                "source_id": source.id,
                "source": source.title,
                "section": chunk.section,
                "date": source.source_date,
                "version": source.version,
                "text": chunk.chunk_text,
            })

    ranked_sources = retrieve_support_documents(
        body.query,
        additional_documents=additional_documents,
    )
    if not ranked_sources:
        return {
            "answer": "I could not find a reliable app-help answer for that question. Contact the selected pharmacy or customer support, and do not rely on this assistant for medical advice.",
            "sources": [],
            "citations": [],
            "handoff": True,
            "handoff_reason": "no_reliable_match",
            "trace_id": trace_id,
        }

    sources = [
        {
            key: document[key]
            for key in ("source_id", "source", "section", "date", "version", "text", "score")
        }
        for document in ranked_sources
    ]
    answer = "Most relevant app-help guidance: " + " ".join(
        source["text"] for source in sources[:2]
    )
    citations = [
        {
            "source_id": source["source_id"],
            "section": source["section"],
            "version": source["version"],
            "score": source["score"],
        }
        for source in sources
    ]
    return {
        "answer": answer,
        "sources": sources,
        "citations": citations,
        "handoff": False,
        "trace_id": trace_id,
        "processing": "on_server_retrieval_only",
    }


@app.post("/api/rag/feedback")
def rag_feedback(
    body: dict[str, Any],
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("rag_answers")
    helpful = body.get("helpful")
    if not isinstance(helpful, bool):
        raise HTTPException(status_code=422, detail="Helpful feedback must be true or false.")
    trace_id = str(body.get("trace_id", ""))
    db.add(AgentMetric(
        agent_name="rag_answers",
        metric_name="helpful" if helpful else "not_helpful",
        metric_value=1.0,
        trace_id=trace_id[:32] or None,
    ))
    db.commit()
    return {"recorded": True}


@app.post("/api/order-recovery")
def order_recovery(
    body: RecoveryActionInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("order_recovery_agent")
    order = db.scalar(
        select(OnlineOrder).where(
            OnlineOrder.id == body.order_id,
            OnlineOrder.customer_uid == (user.actor_uid or user.uid),
        )
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found.")
    if body.action == "change_slot":
        result = {"status": "Needs approval", "message": "Delivery slot change is prepared, not scheduled."}
    elif body.action == "collect":
        result = {"status": "Needs approval", "message": "Store collection is prepared, not confirmed."}
    else:
        result = {"status": "Policy review", "message": "Cancellation and refund require policy and pharmacist or support review."}
    trace_id, _ = new_trace()
    db.add(AgentToolAudit(
        subject_uid=user.actor_uid or user.uid,
        agent_name="order_recovery",
        mcp_server="delivery",
        tool_name=body.action,
        permission_tier=2 if body.action != "cancel_refund" else 3,
        input_payload=sanitize_audit_payload({"order_id": body.order_id, "action": body.action}),
        output_payload=sanitize_audit_payload(result),
        approver_uid=None,
        trace_id=trace_id,
        success=True,
    ))
    db.commit()
    return {"trace_id": trace_id, "timeline": ["Order detected", "Delivery status reviewed", result["status"]], "outcome": result}


@app.get("/api/pharmacist-copilot/{order_id}")
def pharmacist_copilot(
    order_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    require_feature("pharmacist_copilot")
    order = db.scalar(
        select(OnlineOrder).where(
            OnlineOrder.owner_id == user.uid,
            OnlineOrder.id == order_id,
        )
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Review item not found.")
    return {
        "order_id": order.id,
        "summary": "Review the extracted or selected medicines, catalog stock, allergies and past orders.",
        "extracted_medicines": _order_items(order),
        "allergy_flags": [],
        "interaction_flags": [],
        "stock": "See current inventory before approval.",
        "substitute_options": [],
        "past_orders": [],
        "sources": [],
        "requires_human_approval": True,
    }


@app.post("/api/agent/metrics")
def record_agent_metric(
    body: MetricInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("agent_evals")
    db.add(AgentMetric(
        agent_name=body.agent_name,
        metric_name=body.metric_name,
        metric_value=body.metric_value,
    ))
    db.commit()
    return {"recorded": True}


@app.post("/api/agent/kill-switch")
def set_agent_kill_switch(
    body: dict[str, Any],
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    require_feature("agent_evals")
    agent_name = str(body.get("agent_name", "")).strip()
    disabled = body.get("disabled")
    if not agent_name or not isinstance(disabled, bool):
        raise HTTPException(status_code=422, detail="Provide agent_name and disabled.")
    row = db.get(AgentKillSwitch, agent_name)
    if row is None:
        row = AgentKillSwitch(agent_name=agent_name, disabled=disabled)
        db.add(row)
    else:
        row.disabled = disabled
        row.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"agent_name": agent_name, "disabled": disabled}


@app.post("/api/alternatives")
def find_cheaper_alternatives(
    body: AlternativeSearchInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("alternatives")
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")
    source = db.scalar(
        select(Medicine).where(
            Medicine.owner_id == body.store_id,
            Medicine.id == body.medicine_id,
            Medicine.public_listed.is_(True),
        )
    )
    if source is None:
        raise HTTPException(status_code=404, detail="The selected medicine is no longer listed.")
    return {
        "source": {"id": source.id, "name": source.name, "price": str(source.price)},
        "alternatives": [],
        "why": "The catalog does not have verified strength, dosage form and route fields for safe comparison.",
        "substitute_matching_available": False,
        "notice": "Never switch a prescribed brand without asking your doctor or pharmacist.",
    }


@app.get("/api/owner/insights")
def get_owner_insights(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    require_feature("owner_insights")
    low_stock = db.scalar(
        select(func.count(Medicine.id)).where(
            Medicine.owner_id == user.uid,
            Medicine.stock - Medicine.reserved_qty <= 10,
        )
    ) or 0
    expiring = db.scalar(
        select(func.count(Medicine.id)).where(
            Medicine.owner_id == user.uid,
            Medicine.expiry.is_not(None),
        )
    ) or 0
    open_orders = db.scalar(
        select(func.count(OnlineOrder.id)).where(
            OnlineOrder.owner_id == user.uid,
            OnlineOrder.status.in_(["requested", "reviewing"]),
        )
    ) or 0
    payload = {
        "products_low_stock": int(low_stock),
        "products_with_expiry_record": int(expiring),
        "open_requests": int(open_orders),
        "supplier_order": "No automatic order created. Review stock and supplier terms manually.",
    }
    db.add(StoreOwnerInsight(owner_id=user.uid, payload=payload))
    db.commit()
    return payload


@app.get("/api/medicine-cabinet")
def list_medicine_cabinet(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    rows = db.scalars(
        select(MedicineCabinetItem)
        .where(MedicineCabinetItem.subject_uid == (user.actor_uid or user.uid))
        .order_by(MedicineCabinetItem.expiry_date)
    ).all()
    photo_item_ids = set(db.scalars(
        select(MedicineCabinetPhoto.item_id).where(
            MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid)
        )
    ).all())
    today = date.today()
    policy = safety_policy_from_environment()
    _audit_customer_event(db, user, "medicine_cabinet.viewed", "medicine_cabinet")
    db.commit()
    return [
        _cabinet_item_response(
            row,
            today,
            policy,
            photo_available=row.id in photo_item_ids,
        )
        for row in rows
    ]


@app.post("/api/medicine-cabinet", status_code=status.HTTP_201_CREATED)
def create_cabinet_item(
    body: CabinetItemInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    row = MedicineCabinetItem(
        subject_uid=user.actor_uid or user.uid,
        family_profile_id=body.family_profile_id,
        medicine_name=body.medicine_name,
        strength=body.strength,
        expiry_date=body.expiry_date,
        quantity=body.quantity,
        pack_condition=body.pack_condition,
        storage_type=body.storage_type,
        batch_number=body.batch_number,
        is_controlled=body.is_controlled,
        is_injectable=body.is_injectable,
        prescription_required=body.prescription_required,
        normalized_salts=body.normalized_salts,
        daily_dosage_units=Decimal(str(body.daily_dosage_units)) if body.daily_dosage_units is not None else None,
        initial_units_count=body.initial_units_count,
        estimated_depletion_date=body.estimated_depletion_date,
        taper_schedule_json=body.taper_schedule_json,
        source_type=body.source_type,
    )
    db.add(row)
    db.flush()
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_item.created",
        "medicine_cabinet_item",
        str(row.id),
    )
    db.commit()
    return _cabinet_item_response(row, date.today(), safety_policy_from_environment())


def _cabinet_item_response(
    row: MedicineCabinetItem,
    today: date,
    policy: SafetyPolicy,
    *,
    photo_available: bool = False,
) -> dict[str, Any]:
    expiry_date = date.fromisoformat(row.expiry_date)
    safety_check = evaluate_medicine_safety(
        expiry_date=expiry_date,
        pack_condition=row.pack_condition,
        storage_type=row.storage_type,
        is_controlled=row.is_controlled,
        is_injectable=row.is_injectable,
        prescription_required=row.prescription_required,
        recalled=None,
        verified_clinic=False,
        today=today,
        policy=policy,
    )
    normalized = (
        getattr(row, "normalized_salts", [])
        if isinstance(getattr(row, "normalized_salts", None), list)
        else []
    )
    is_antibiotic = any(
        isinstance(salt, dict) and salt.get("is_antibiotic") is True
        for salt in normalized
    )
    antibiotic_name_terms = (
        "amoxicillin",
        "azithromycin",
        "ciprofloxacin",
        "cefixime",
        "doxycycline",
        "metronidazole",
    )
    is_antibiotic = is_antibiotic or any(
        term in row.medicine_name.casefold() for term in antibiotic_name_terms
    )
    return {
        "id": row.id,
        "medicine_name": row.medicine_name,
        "strength": row.strength,
        "expiry_date": row.expiry_date,
        "expiry_month": expiry_date.strftime("%m/%Y"),
        "quantity": row.quantity,
        "pack_condition": row.pack_condition,
        "storage_type": row.storage_type,
        "batch_number": row.batch_number,
        "is_controlled": row.is_controlled,
        "is_injectable": row.is_injectable,
        "prescription_required": row.prescription_required,
        "family_profile_id": getattr(row, "family_profile_id", None),
        "normalized_salts": normalized,
        "daily_dosage_units": (
            float(row.daily_dosage_units)
            if getattr(row, "daily_dosage_units", None) is not None
            else None
        ),
        "initial_units_count": getattr(row, "initial_units_count", None),
        "estimated_depletion_date": (
            row.estimated_depletion_date.isoformat()
            if getattr(row, "estimated_depletion_date", None) is not None
            else None
        ),
        "taper_schedule_json": getattr(row, "taper_schedule_json", None),
        "source_type": getattr(row, "source_type", "manual"),
        "is_antibiotic": is_antibiotic,
        "course_completion_badge": "Complete Full Course" if is_antibiotic else None,
        "antibiotic_reuse_warning": (
            "Do not reuse leftover antibiotics. Complete the prescribed course and consult a pharmacist."
            if is_antibiotic
            else None
        ),
        "photo_available": photo_available,
        "status": cabinet_expiry_status(expiry_date, today),
        "expiry_reminder": cabinet_expiry_reminder(expiry_date, today),
        "safety_check": safety_check,
    }


def _validate_cabinet_image(image: bytes, media_type: str) -> None:
    if not image or len(image) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Medicine pack photos must be non-empty and no larger than 5 MB.",
        )
    signatures = {
        "image/jpeg": image.startswith(b"\xff\xd8\xff"),
        "image/png": image.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": (
            len(image) >= 12
            and image.startswith(b"RIFF")
            and image[8:12] == b"WEBP"
        ),
    }
    if media_type not in signatures or not signatures[media_type]:
        raise HTTPException(
            status_code=415,
            detail="Choose a valid JPEG, PNG, or WebP medicine pack photo.",
        )


def _order_notification_mode() -> str:
    default_mode = (
        "local"
        if os.environ.get("APP_ENV", "production").strip().casefold() == "development"
        else "provider"
    )
    mode = os.environ.get("ORDER_NOTIFICATION_MODE", default_mode).strip().casefold()
    if mode not in {"local", "provider"}:
        raise RuntimeError("ORDER_NOTIFICATION_MODE must be 'local' or 'provider'.")
    return mode


async def _read_cabinet_image(request: Request) -> tuple[bytes, str]:
    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > 5 * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail="Medicine pack photos must be no larger than 5 MB.",
        )
    chunks = bytearray()
    async for chunk in request.stream():
        if len(chunks) + len(chunk) > 5 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="Medicine pack photos must be no larger than 5 MB.",
            )
        chunks.extend(chunk)
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    image = bytes(chunks)
    _validate_cabinet_image(image, media_type)
    return image, media_type


@app.get("/api/medicine-cabinet/capabilities")
def medicine_cabinet_capabilities(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    try:
        validate_keyring()
        photo_storage_available = True
    except PrescriptionEncryptionError:
        photo_storage_available = False
    photo_consent = db.get(CustomerConsent, (user.uid, "medicine_cabinet_photo"))
    return {
        "photo_storage_available": photo_storage_available,
        "photo_consent_granted": bool(
            photo_consent and photo_consent.consented and photo_consent.revoked_at is None
        ),
        "ocr_available": shutil.which("tesseract") is not None,
        "ocr_mode": "local_tesseract",
        "expiry_notifications": "in_app_when_cabinet_is_opened",
        "order_notifications": (
            "store_dashboard_and_configured_email"
            if _order_notification_mode() == "provider"
            else "store_dashboard_only"
        ),
        "sms_available": False,
        "push_available": False,
    }


@app.put("/api/medicine-cabinet/{item_id}/photo")
async def save_medicine_cabinet_photo(
    item_id: int,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet_photo")
    image, media_type = await _read_cabinet_image(request)
    try:
        validate_keyring()
        item = db.scalar(
            select(MedicineCabinetItem).where(
                MedicineCabinetItem.id == item_id,
                MedicineCabinetItem.subject_uid == (user.actor_uid or user.uid),
            )
        )
        if item is None:
            raise HTTPException(status_code=404, detail="Medicine cabinet item not found.")
        associated_data = f"medicine-cabinet-photo:{user.actor_uid or user.uid}:{item_id}".encode()
        key_version, encrypted_image = encrypt_bytes(image, associated_data)
    except PrescriptionEncryptionError as error:
        raise HTTPException(
            status_code=503,
            detail="Encrypted photo storage is not configured.",
        ) from error
    photo = db.scalar(
        select(MedicineCabinetPhoto).where(
            MedicineCabinetPhoto.item_id == item_id,
            MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if photo is None:
        photo = MedicineCabinetPhoto(
            item_id=item_id,
            subject_uid=user.actor_uid or user.uid,
            media_type=media_type,
            encryption_key_version=key_version,
            encrypted_image=encrypted_image,
        )
        db.add(photo)
    else:
        photo.media_type = media_type
        photo.encryption_key_version = key_version
        photo.encrypted_image = encrypted_image
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_photo.saved",
        "medicine_cabinet_photo",
        str(item_id),
    )
    db.commit()
    return {"item_id": item_id, "photo_available": True, "encrypted": True}


@app.get("/api/medicine-cabinet/{item_id}/photo")
def get_medicine_cabinet_photo(
    item_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> Response:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet_photo")
    photo = db.scalar(
        select(MedicineCabinetPhoto).where(
            MedicineCabinetPhoto.item_id == item_id,
            MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if photo is None:
        raise HTTPException(status_code=404, detail="Medicine cabinet photo not found.")
    associated_data = f"medicine-cabinet-photo:{user.actor_uid or user.uid}:{item_id}".encode()
    try:
        image = decrypt_bytes(
            photo.encrypted_image,
            associated_data,
            photo.encryption_key_version,
        )
    except PrescriptionEncryptionError as error:
        raise HTTPException(
            status_code=503,
            detail="The medicine photo could not be decrypted with the configured keyring.",
        ) from error
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_photo.viewed",
        "medicine_cabinet_photo",
        str(item_id),
    )
    db.commit()
    return Response(
        content=image,
        media_type=photo.media_type,
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@app.delete("/api/medicine-cabinet/{item_id}/photo", status_code=status.HTTP_204_NO_CONTENT)
def delete_medicine_cabinet_photo(
    item_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> Response:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    photo = db.scalar(
        select(MedicineCabinetPhoto).where(
            MedicineCabinetPhoto.item_id == item_id,
            MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if photo is None:
        raise HTTPException(status_code=404, detail="Medicine cabinet photo not found.")
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_photo.deleted",
        "medicine_cabinet_photo",
        str(item_id),
    )
    db.delete(photo)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/medicine-cabinet/ocr")
async def recognize_medicine_cabinet_photo(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet_photo")
    image, _media_type = await _read_cabinet_image(request)
    tesseract = shutil.which("tesseract")
    if not tesseract:
        raise HTTPException(
            status_code=503,
            detail="Local OCR is unavailable. Install Tesseract on the API host.",
        )
    try:
        result = subprocess.run(
            [tesseract, "stdin", "stdout", "-l", "eng", "--psm", "6"],
            input=image,
            capture_output=True,
            check=False,
            timeout=30,
        )
    except subprocess.TimeoutExpired as error:
        raise HTTPException(status_code=504, detail="Local OCR timed out; enter details manually.") from error
    if result.returncode != 0:
        raise HTTPException(status_code=422, detail="Local OCR could not read this photo; enter details manually.")
    try:
        extracted_text = result.stdout.decode("utf-8").strip()[:10000]
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=422, detail="Local OCR returned invalid text; enter details manually.") from error
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_photo.ocr_requested",
        "medicine_cabinet_photo",
    )
    db.commit()
    return {
        "text": extracted_text,
        "requires_manual_confirmation": True,
        "provider": "local_tesseract",
    }


@app.delete("/api/medicine-cabinet/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_cabinet_item(
    item_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> Response:
    require_feature("medicine_cabinet")
    _require_customer_consent(db, user, "medicine_cabinet")
    row = db.scalar(
        select(MedicineCabinetItem).where(
            MedicineCabinetItem.id == item_id,
            MedicineCabinetItem.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Medicine cabinet item not found.")
    photo = db.scalar(
        select(MedicineCabinetPhoto).where(
            MedicineCabinetPhoto.item_id == row.id,
            MedicineCabinetPhoto.subject_uid == (user.actor_uid or user.uid),
        )
    )
    if photo is not None:
        _audit_customer_event(
            db,
            user,
            "medicine_cabinet_photo.deleted_with_item",
            "medicine_cabinet_photo",
            str(row.id),
        )
    _audit_customer_event(
        db,
        user,
        "medicine_cabinet_item.deleted",
        "medicine_cabinet_item",
        str(row.id),
    )
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/emergency-card")
def get_emergency_card(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any] | None:
    require_feature("emergency_card")
    row = db.get(EmergencyCard, user.actor_uid or user.uid)
    if row is None:
        return None
    return {"fields": row.fields, "visible_fields": row.visible_fields, "share_expires_at": row.share_expires_at.isoformat() if row.share_expires_at else None}


@app.put("/api/emergency-card")
def save_emergency_card(
    body: EmergencyCardInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("emergency_card")
    subject_uid = user.actor_uid or user.uid
    row = db.get(EmergencyCard, subject_uid)
    if row is None:
        row = EmergencyCard(subject_uid=subject_uid, fields=body.fields, visible_fields=body.visible_fields)
        db.add(row)
    else:
        row.fields = body.fields
        row.visible_fields = body.visible_fields
    db.commit()
    return {"fields": row.fields, "visible_fields": row.visible_fields}


@app.get("/api/optional-extras")
def list_optional_extras(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("optional_extras")
    rows = db.scalars(
        select(OptionalExtraRequest)
        .where(OptionalExtraRequest.subject_uid == (user.actor_uid or user.uid))
        .order_by(OptionalExtraRequest.created_at.desc())
    ).all()
    return [{"id": row.id, "extra_type": row.extra_type, "payload": row.payload, "created_at": row.created_at.isoformat()} for row in rows]


@app.post("/api/optional-extras", status_code=status.HTTP_201_CREATED)
def create_optional_extra(
    body: OptionalExtraInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("optional_extras")
    row = OptionalExtraRequest(subject_uid=user.actor_uid or user.uid, extra_type=body.extra_type, payload=body.payload)
    db.add(row)
    db.commit()
    return {"id": row.id, "extra_type": row.extra_type, "payload": row.payload}


_PROVIDER_WORKFLOW_FLAGS = {
    "teleconsultation": "teleconsultation",
    "lab_request": "lab_requests",
    "health_record": "health_records",
    "payment_request": "payments",
    "subscription": "subscriptions",
    "delivery_tracking": "delivery_tracking",
    "compliance": "compliance_workflows",
}


@app.get("/api/customer/provider-workflows")
def list_provider_workflows(
    kind: Literal[
        "teleconsultation",
        "lab_request",
        "health_record",
        "payment_request",
        "subscription",
        "delivery_tracking",
        "compliance",
    ] | None = None,
    user: Annotated[AuthenticatedUser, Depends(require_customer)] = None,
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    if kind:
        require_feature(_PROVIDER_WORKFLOW_FLAGS[kind])
    rows = db.scalars(
        select(OptionalExtraRequest)
        .where(OptionalExtraRequest.subject_uid == (user.actor_uid or user.uid))
        .order_by(OptionalExtraRequest.created_at.desc())
    ).all()
    if kind:
        rows = [row for row in rows if row.extra_type == kind]
    return [
        {
            "id": row.id,
            "kind": row.extra_type,
            "provider": row.payload.get("provider", ""),
            "reference": row.payload.get("reference", ""),
            "status": row.payload.get("status", "pending_provider"),
            "payload": row.payload,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@app.post("/api/customer/provider-workflows", status_code=status.HTTP_201_CREATED)
def create_provider_workflow(
    body: ProviderWorkflowInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature(_PROVIDER_WORKFLOW_FLAGS[body.kind])
    provider = body.provider.strip()
    if provider and provider.casefold().startswith(("__required_", "placeholder")):
        raise HTTPException(
            status_code=503,
            detail="The provider integration is not configured.",
        )
    forbidden_keys = {
        key.casefold()
        for key in body.payload
        if key.casefold() in {
            "upi_pin", "otp", "card_number", "cvv", "password",
            "secret", "client_secret", "private_key",
        }
    }
    if forbidden_keys:
        raise HTTPException(
            status_code=422,
            detail="Payment credentials and secrets must not be submitted to this API.",
        )
    payload = dict(body.payload)
    payload.update({
        "provider": provider,
        "reference": body.reference.strip(),
        "status": "pending_provider",
    })
    row = OptionalExtraRequest(
        subject_uid=user.actor_uid or user.uid,
        extra_type=body.kind,
        payload=payload,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "kind": row.extra_type,
        "provider": provider,
        "reference": body.reference.strip(),
        "status": "pending_provider",
        "payload": payload,
        "created_at": row.created_at.isoformat(),
    }


@app.get("/api/customer/reminders")
def list_medication_reminders(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medication_reminders")
    consent = db.get(CustomerConsent, (user.uid, "medication_reminders"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit reminder consent is required.")
    customer_uid = user.actor_uid or user.uid
    reminders = db.scalars(
        select(MedicationReminder)
        .where(
            MedicationReminder.customer_uid == customer_uid,
            MedicationReminder.active.is_(True),
        )
        .order_by(MedicationReminder.period, MedicationReminder.scheduled_time)
    ).all()
    reminder_ids = [reminder.id for reminder in reminders]
    logs = db.scalars(
        select(MedicationDoseLog)
        .where(
            MedicationDoseLog.customer_uid == customer_uid,
            MedicationDoseLog.reminder_id.in_(reminder_ids),
        )
        .order_by(MedicationDoseLog.taken_at.desc())
    ).all() if reminder_ids else []
    today = datetime.now(timezone.utc).date()
    latest_today = {
        log.reminder_id: log.taken_at
        for log in logs
        if log.taken_at.date() == today
    }
    now = datetime.now(timezone.utc)
    return {
        "reminders": [
            {
                "id": reminder.id,
                "medicine_id": reminder.medicine_id,
                "medicine_name": reminder.medicine_name,
                "period": reminder.period,
                "scheduled_time": reminder.scheduled_time,
                "quantity_remaining": reminder.quantity_remaining,
                "taken_at": latest_today.get(reminder.id).isoformat()
                if latest_today.get(reminder.id) is not None else None,
                "status": _dose_status(
                    reminder.scheduled_time,
                    now,
                    latest_today.get(reminder.id) is not None,
                ),
            }
            for reminder in reminders
        ]
    }


@app.post("/api/customer/reminders", status_code=status.HTTP_201_CREATED)
def create_medication_reminder(
    body: MedicationReminderInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medication_reminders")
    consent = db.get(CustomerConsent, (user.uid, "medication_reminders"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit reminder consent is required.")
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")
    medicine = db.scalar(
        select(Medicine).where(
            Medicine.owner_id == store.id,
            Medicine.id == body.medicine_id,
            Medicine.public_listed.is_(True),
        )
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="This medicine is not currently listed.")
    reminder = MedicationReminder(
        customer_uid=user.actor_uid or user.uid,
        owner_id=store.id,
        medicine_id=medicine.id,
        medicine_name=medicine.name,
        period=body.period,
        scheduled_time=body.scheduled_time,
        quantity_remaining=body.quantity_remaining,
    )
    db.add(reminder)
    db.flush()
    _audit_customer_event(
        db,
        user,
        "medication_reminder.created",
        "medication_reminder",
        str(reminder.id),
        owner_id=store.id,
        subject_uid=reminder.customer_uid,
    )
    db.commit()
    return {
        "id": reminder.id,
        "medicine_name": reminder.medicine_name,
        "period": reminder.period,
        "scheduled_time": reminder.scheduled_time,
        "quantity_remaining": reminder.quantity_remaining,
        "status": "Upcoming",
    }


@app.post("/api/customer/reminders/{reminder_id}/taken")
def mark_medication_dose_taken(
    reminder_id: int,
    body: MedicationDoseInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medication_reminders")
    if not body.taken:
        raise HTTPException(status_code=422, detail="A taken-dose confirmation is required.")
    customer_uid = user.actor_uid or user.uid
    reminder = db.scalar(
        select(MedicationReminder)
        .where(
            MedicationReminder.id == reminder_id,
            MedicationReminder.customer_uid == customer_uid,
            MedicationReminder.active.is_(True),
        )
        .with_for_update()
    )
    if reminder is None:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    today = datetime.now(timezone.utc).date()
    existing = db.scalar(
        select(MedicationDoseLog)
        .where(
            MedicationDoseLog.reminder_id == reminder.id,
            MedicationDoseLog.customer_uid == customer_uid,
            MedicationDoseLog.taken_at >= datetime.combine(today, datetime.min.time()).replace(tzinfo=timezone.utc),
        )
        .order_by(MedicationDoseLog.taken_at.desc())
        .limit(1)
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="This dose is already marked taken today.")
    db.add(MedicationDoseLog(reminder_id=reminder.id, customer_uid=customer_uid))
    if reminder.quantity_remaining > 0:
        reminder.quantity_remaining -= 1
    _audit_customer_event(
        db,
        user,
        "medication_reminder.taken",
        "medication_reminder",
        str(reminder.id),
        owner_id=reminder.owner_id,
        subject_uid=customer_uid,
    )
    db.commit()
    return {
        "id": reminder.id,
        "status": "Taken",
        "quantity_remaining": reminder.quantity_remaining,
    }


@app.get("/api/customer/refills")
def list_smart_refills(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    require_feature("medication_reminders")
    consent = db.get(CustomerConsent, (user.uid, "medication_reminders"))
    if consent is None or not consent.consented:
        raise HTTPException(status_code=403, detail="Explicit reminder consent is required.")
    customer_uid = user.actor_uid or user.uid
    reminders = db.scalars(
        select(MedicationReminder)
        .where(
            MedicationReminder.customer_uid == customer_uid,
            MedicationReminder.active.is_(True),
        )
        .order_by(MedicationReminder.medicine_name)
    ).all()
    orders = db.scalars(
        select(OnlineOrder)
        .where(OnlineOrder.customer_uid == customer_uid)
        .order_by(OnlineOrder.created_at.desc())
        .limit(100)
    ).all()
    estimates = []
    for reminder in reminders:
        previous = next(
            (
                order
                for order in orders
                if any(
                    item.get("medicine_id") == reminder.medicine_id
                    for item in (order.items or [])
                )
            ),
            None,
        )
        daily_schedules = sum(
            1
            for other in reminders
            if other.medicine_id == reminder.medicine_id
        )
        runs_out = _estimate_refill_days(
            reminder.quantity_remaining,
            daily_schedules,
        )
        estimates.append(
            {
                "medicine_id": reminder.medicine_id,
                "medicine_name": reminder.medicine_name,
                "quantity_remaining": reminder.quantity_remaining,
                "runs_out_in_days": runs_out,
                "previous_order_id": previous.id if previous is not None else None,
                "why": (
                    "This estimate is based only on the quantity you entered and your recorded reminder schedule."
                    if reminder.quantity_remaining > 0
                    else "No remaining quantity was entered. Confirm the label and ask a pharmacist."
                ),
            }
        )
    return {"refills": estimates}


@app.get("/api/customer/ai-history")
def list_ai_chat_history(
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> list[dict[str, Any]]:
    require_feature("ai_chat")
    rows = db.scalars(
        select(AIChatHistory)
        .where(AIChatHistory.subject_uid == (user.actor_uid or user.uid))
        .order_by(AIChatHistory.created_at.desc())
        .limit(50)
    ).all()
    _audit_customer_event(
        db,
        user,
        "customer.ai_history.viewed",
        "ai_chat_history",
        None,
    )
    db.commit()
    return [
        {
            "id": row.id,
            "store_id": row.store_id,
            "reply": row.reply,
            "why": row.why,
            "product_ids": row.product_ids,
            "emergency_stop": row.emergency_stop,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@app.post("/api/ai/chat")
def customer_ai_chat(
    body: AIChatInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    if is_emergency_query(body.message):
        return {
            "emergency_stop": True,
            "reply": "Call emergency services now",
            "why": "Emergency words stop this assistant.",
            "products": [],
        }
    if _is_medical_advice_request(body.message):
        return {
            "emergency_stop": False,
            "reply": "I can’t assess symptoms or advise how to use medicine. Please talk to a pharmacist.",
            "why": "Health-related questions need a qualified human.",
            "products": [],
        }

    require_feature("ai_chat")
    require_feature("claude_catalog_match")
    consent = db.get(CustomerConsent, (user.uid, "ai_chat"))
    if consent is None or not consent.consented:
        raise HTTPException(
            status_code=403,
            detail="Explicit consent is required before using AI catalog search.",
        )

    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This pharmacy is not available.")

    medicines = db.scalars(
        select(Medicine)
        .where(
            Medicine.owner_id == store.id,
            Medicine.public_listed.is_(True),
        )
        .order_by(Medicine.name)
        .limit(250)
    ).all()
    _audit_customer_event(
        db,
        user,
        "customer.ai_catalog_search",
        "public_catalog",
        store.id,
    )
    candidates = [
        {
            "id": medicine.id,
            "name": medicine.name,
            "generic": medicine.generic,
            "brand": medicine.brand,
        }
        for medicine in medicines
    ]
    try:
        matched_ids = match_catalog_ids_with_claude(
            body.message,
            candidates,
            db=db,
            subject_id=user.uid,
            consent_purpose="ai_chat",
            feature_name="ai_chat",
        )
    except ClaudeRateLimitExceeded as error:
        db.commit()
        raise HTTPException(status_code=429, detail=str(error)) from error
    except ClaudeGatewayError as error:
        db.commit()
        raise HTTPException(status_code=503, detail=str(error)) from error

    matched_products = [
        {
            "id": medicine.id,
            "name": medicine.name,
            "price": str(medicine.price),
            "available": medicine.stock > _medicine_reserved_qty(medicine),
            "prescription_required": medicine.prescription_required,
        }
        for medicine in medicines
        if medicine.id in matched_ids
    ]
    reply = (
        "No data found in this pharmacy’s public catalog."
        if not matched_products
        else "These listed products may match your search. Confirm the exact product and strength with the pharmacy."
    )
    db.add(
        AIChatHistory(
            subject_uid=user.actor_uid or user.uid,
            store_id=store.id,
            reply=reply,
            why="Results are limited to this pharmacy’s public catalog listings.",
            product_ids=[product["id"] for product in matched_products],
            emergency_stop=False,
        )
    )
    db.commit()
    return {
        "emergency_stop": False,
        "reply": reply,
        "why": "Results are limited to this pharmacy’s public catalog listings.",
        "products": matched_products,
    }


@app.post("/api/customer/chat", status_code=status.HTTP_201_CREATED)
def send_customer_chat(
    body: CustomerChatInput,
    user: Annotated[AuthenticatedUser, Depends(require_customer)],
    db: Session = Depends(get_customer_db),
) -> dict[str, Any]:
    store = db.get(Store, body.store_id)
    if not _public_storefront_is_available(store):
        raise HTTPException(status_code=404, detail="This store is not accepting messages.")
    customer_uid = user.actor_uid or user.uid
    thread_id = body.thread_id or str(uuid4())
    previous = db.scalar(
        select(StoreChatMessage)
        .where(
            StoreChatMessage.owner_id == store.id,
            StoreChatMessage.customer_uid == customer_uid,
            StoreChatMessage.thread_id == thread_id,
        )
        .limit(1)
    )
    if body.thread_id and previous is None:
        raise HTTPException(status_code=404, detail="Chat thread not found.")
    medicines = db.scalars(
        select(Medicine)
        .where(Medicine.owner_id == store.id, Medicine.public_listed.is_(True))
        .order_by(Medicine.name)
    ).all()
    ai_matched_ids: set[int] = set()
    ai_intent = _store_support_intent(body.body) if body.ai_assist else None
    direct_matches = _matching_chat_medicines(body.body, medicines)
    if (
        body.ai_assist
        and not direct_matches
        and not _is_medical_advice_request(body.body)
        and ai_intent is None
    ):
        if len(medicines) > 250:
            raise HTTPException(
                status_code=422,
                detail="AI chat matching is limited to 250 public listings. Continue without AI or ask the store team.",
            )
        try:
            safe_query, rerank_candidates = retrieve_catalog_candidates(
                body.body,
                [
                    {
                        "id": medicine.id,
                        "name": medicine.name,
                        "generic": medicine.generic,
                        "brand": medicine.brand,
                    }
                    for medicine in medicines[:250]
                ],
            )
            if rerank_candidates:
                ai_matched_ids = match_catalog_ids(
                    safe_query,
                    rerank_candidates,
                )
        except VertexAIError as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
    message = StoreChatMessage(
        owner_id=store.id,
        customer_uid=customer_uid,
        customer_email=user.email,
        thread_id=thread_id,
        sender="customer",
        body=field_encryptor.encrypt_field(body.body),
    )
    bot_message = StoreChatMessage(
        owner_id=store.id,
        customer_uid=customer_uid,
        customer_email=user.email,
        thread_id=thread_id,
        sender="bot",
        body=field_encryptor.encrypt_field(
            _store_chat_bot_reply(
                body.body,
                medicines,
                ai_matched_ids,
                ai_intent,
                store,
            )
        ),
    )
    db.add_all([message, bot_message])
    db.commit()
    return {
        "id": message.id,
        "thread_id": message.thread_id,
        "sender": message.sender,
        "body": field_encryptor.decrypt_field(message.body),
        "created_at": message.created_at.isoformat(),
        "bot_message": {
            "id": bot_message.id,
            "thread_id": bot_message.thread_id,
            "sender": bot_message.sender,
            "body": field_encryptor.decrypt_field(bot_message.body),
            "created_at": bot_message.created_at.isoformat(),
        },
    }


@app.get("/api/storefront/chat")
def list_store_chat(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    messages = db.scalars(
        select(StoreChatMessage)
        .where(StoreChatMessage.owner_id == user.uid)
        .order_by(StoreChatMessage.created_at.desc())
        .limit(500)
    ).all()
    threads: dict[str, dict[str, Any]] = {}
    for item in messages:
        thread = threads.setdefault(
            item.thread_id,
            {
                "thread_id": item.thread_id,
                "customer_uid": item.customer_uid,
                "customer_email": item.customer_email,
                "messages": [],
            },
        )
        thread["messages"].append(
            {
                "id": item.id,
                "sender": item.sender,
                "body": field_encryptor.decrypt_field(item.body),
                "created_at": item.created_at.isoformat(),
            }
        )
    return list(threads.values())


@app.post("/api/storefront/chat/{thread_id}", status_code=status.HTTP_201_CREATED)
def reply_store_chat(
    thread_id: str,
    body: OwnerChatReplyInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    previous = db.scalar(
        select(StoreChatMessage)
        .where(StoreChatMessage.owner_id == user.uid, StoreChatMessage.thread_id == thread_id)
        .limit(1)
    )
    if previous is None:
        raise HTTPException(status_code=404, detail="Chat thread not found.")
    message = StoreChatMessage(
        owner_id=user.uid,
        customer_uid=previous.customer_uid,
        customer_email=previous.customer_email,
        thread_id=thread_id,
        sender="owner",
        body=field_encryptor.encrypt_field(body.body),
    )
    db.add(message)
    db.commit()
    return {
        "id": message.id,
        "thread_id": message.thread_id,
        "sender": message.sender,
        "body": field_encryptor.decrypt_field(message.body),
        "created_at": message.created_at.isoformat(),
    }


@app.get("/api/team/invitations")
def list_staff_invitations(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    invitations = db.scalars(
        select(StaffInvitation)
        .where(StaffInvitation.owner_id == user.uid)
        .order_by(StaffInvitation.created_at.desc())
        .limit(100)
    ).all()
    now = datetime.now(timezone.utc)
    return [
        {
            "id": invitation.id,
            "email": invitation.email,
            "status": (
                "revoked" if invitation.revoked_at
                else "accepted" if invitation.accepted_at
                else "expired" if invitation.expires_at <= now
                else "pending"
            ),
            "created_at": invitation.created_at.isoformat(),
            "expires_at": invitation.expires_at.isoformat(),
            "accepted_by": invitation.accepted_by,
            "permissions": invitation.permissions,
        }
        for invitation in invitations
    ]


@app.post("/api/team/invitations", status_code=status.HTTP_201_CREATED)
def invite_staff(
    body: StaffInvitationInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    _ensure_store(db, user)
    now = datetime.now(timezone.utc)
    active_staff = db.scalar(
        select(StaffInvitation.id)
        .where(
            StaffInvitation.owner_id == user.uid,
            StaffInvitation.email == body.email,
            StaffInvitation.accepted_at.is_not(None),
            StaffInvitation.revoked_at.is_(None),
        )
        .limit(1)
    )
    if active_staff is not None:
        raise HTTPException(status_code=409, detail="This email already has active staff access.")
    previous = db.scalars(
        select(StaffInvitation)
        .where(
            StaffInvitation.owner_id == user.uid,
            StaffInvitation.email == body.email,
            StaffInvitation.accepted_at.is_(None),
            StaffInvitation.revoked_at.is_(None),
            StaffInvitation.expires_at > now,
        )
        .with_for_update()
    ).all()
    for invitation in previous:
        invitation.expires_at = now

    token = secrets.token_urlsafe(32)
    invitation = StaffInvitation(
        owner_id=user.uid,
        email=body.email,
        token_hash=hashlib.sha256(token.encode("utf-8")).hexdigest(),
        created_by=user.actor_uid or user.uid,
        expires_at=now + timedelta(hours=24),
        permissions=body.permissions,
    )
    db.add(invitation)
    db.flush()
    _send_staff_invitation(body.email, token)
    db.commit()
    return {
        "id": invitation.id,
        "email": invitation.email,
        "status": "pending",
        "expires_at": invitation.expires_at.isoformat(),
        "permissions": invitation.permissions,
    }


@app.put("/api/team/invitations/{invitation_id}/permissions")
def update_staff_permissions(
    invitation_id: int,
    body: StaffPermissionsInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    invitation = db.scalar(
        select(StaffInvitation)
        .where(
            StaffInvitation.owner_id == user.uid,
            StaffInvitation.id == invitation_id,
            StaffInvitation.revoked_at.is_(None),
        )
        .with_for_update()
    )
    if invitation is None:
        raise HTTPException(status_code=404, detail="Active invitation or staff access not found.")
    if invitation.accepted_at is None and invitation.expires_at <= datetime.now(timezone.utc):
        raise HTTPException(status_code=409, detail="This invitation has expired.")
    active_invitations = [invitation]
    if invitation.accepted_by and invitation.accepted_at is not None:
        active_invitations = db.scalars(
            select(StaffInvitation)
            .where(
                StaffInvitation.owner_id == user.uid,
                StaffInvitation.accepted_by == invitation.accepted_by,
                StaffInvitation.accepted_at.is_not(None),
                StaffInvitation.revoked_at.is_(None),
            )
            .order_by(StaffInvitation.id)
            .with_for_update()
        ).all()
    for active_invitation in active_invitations:
        active_invitation.permissions = list(body.permissions)
    _audit(
        db,
        user.uid,
        user.actor_uid or user.uid,
        "staff.permissions.updated",
        "staff_invitations",
        len(active_invitations),
    )
    db.commit()
    return {"id": invitation.id, "permissions": invitation.permissions}


@app.delete("/api/team/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_staff_invitation(
    invitation_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> Response:
    invitation = db.scalar(
        select(StaffInvitation)
        .where(
            StaffInvitation.owner_id == user.uid,
            StaffInvitation.id == invitation_id,
            StaffInvitation.accepted_at.is_(None),
        )
        .with_for_update()
    )
    if invitation is None:
        raise HTTPException(status_code=404, detail="Pending staff invitation not found.")
    invitation.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/team/invitations/accept")
def accept_staff_invitation(
    body: StaffInvitationAcceptance,
    user: Annotated[AuthenticatedUser, Depends(get_verified_user)],
    db: Session = Depends(get_db),
) -> dict[str, str]:
    require_staging_synthetic_identity(user)
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="This account is already assigned to a store.")

    actor_uid = user.actor_uid or user.uid
    db.execute(
        text(
            "select set_config('app.user_id', :user_id, true), "
            "set_config('app.actor_id', :actor_id, true)"
        ),
        {"user_id": actor_uid, "actor_id": actor_uid},
    )
    if db.get(Store, actor_uid) is not None:
        raise HTTPException(
            status_code=409,
            detail="This account already owns a store. Accept the staff invitation with a separate account.",
        )

    token_hash = hashlib.sha256(body.token.encode("utf-8")).hexdigest()
    db.execute(
        text("select set_config('app.invitation_hash', :token_hash, true)"),
        {"token_hash": token_hash},
    )
    invitation = db.scalar(
        select(StaffInvitation).where(StaffInvitation.token_hash == token_hash).with_for_update()
    )
    now = datetime.now(timezone.utc)
    if (
        invitation is None
        or invitation.accepted_at is not None
        or invitation.revoked_at is not None
        or invitation.expires_at <= now
    ):
        raise HTTPException(status_code=400, detail="This staff invitation is invalid or has expired.")
    if invitation.email != user.email.casefold():
        raise HTTPException(status_code=403, detail="Sign in with the email address that received this invitation.")

    firebase_user = firebase_admin_auth.get_user(actor_uid, app=get_identity_platform_app())
    custom_claims = dict(firebase_user.custom_claims or {})
    existing_role = custom_claims.get("store_role")
    if existing_role and not (
        existing_role == "staff"
        and custom_claims.get("store_owner_id") == invitation.owner_id
    ):
        raise HTTPException(status_code=409, detail="This account already has a store access assignment.")
    custom_claims["store_role"] = "staff"
    custom_claims["store_owner_id"] = invitation.owner_id
    firebase_admin_auth.set_custom_user_claims(
        actor_uid,
        custom_claims,
        app=get_identity_platform_app(),
    )
    invitation.accepted_by = actor_uid
    invitation.accepted_at = now
    db.commit()
    return {"status": "accepted", "message": "Sign out and sign in again to activate staff access."}


@app.delete("/api/team/staff/{staff_uid}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_staff_access(
    staff_uid: str,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> Response:
    if staff_uid == user.uid:
        raise HTTPException(status_code=422, detail="The owner account cannot be removed as staff.")
    invitation = db.scalar(
        select(StaffInvitation)
        .where(
            StaffInvitation.owner_id == user.uid,
            StaffInvitation.accepted_by == staff_uid,
            StaffInvitation.revoked_at.is_(None),
        )
        .order_by(StaffInvitation.accepted_at.desc())
        .with_for_update()
    )
    if invitation is None:
        raise HTTPException(status_code=404, detail="Active staff access not found.")
    firebase_user = firebase_admin_auth.get_user(staff_uid, app=get_identity_platform_app())
    custom_claims = dict(firebase_user.custom_claims or {})
    if (
        custom_claims.get("store_role") != "staff"
        or custom_claims.get("store_owner_id") != user.uid
    ):
        raise HTTPException(status_code=409, detail="Staff assignment no longer matches this store.")
    custom_claims["store_role"] = "disabled"
    custom_claims.pop("store_owner_id", None)
    firebase_admin_auth.set_custom_user_claims(
        staff_uid,
        custom_claims,
        app=get_identity_platform_app(),
    )
    firebase_admin_auth.revoke_refresh_tokens(staff_uid, app=get_identity_platform_app())
    invitation.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/workspace")
def get_workspace(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    staff_permissions = _staff_permissions_for_user(db, user) if user.role == "staff" else ()
    if user.role == "staff" and not staff_permissions:
        raise HTTPException(status_code=403, detail="The store owner has not granted any workspace access.")
    store = _ensure_store(db, user)
    settings = db.get(PrivacySettings, user.uid) if user.role == "owner" else None
    medicines = db.scalars(
        select(Medicine).where(Medicine.owner_id == user.uid).order_by(Medicine.id)
    ).all()
    sales = (
        db.scalars(
            select(Sale).where(Sale.owner_id == user.uid).order_by(Sale.created_at.desc())
        ).all()
        if user.role == "owner"
        else []
    )
    purchases = (
        db.scalars(
            select(Purchase).where(Purchase.owner_id == user.uid).order_by(Purchase.created_at.desc())
        ).all()
        if user.role == "owner"
        else []
    )
    collections = (
        db.scalars(
            select(WorkspaceCollection).where(WorkspaceCollection.owner_id == user.uid)
        ).all()
        if user.role == "owner"
        else []
    )
    sale_rows = [
        _jsonable_transaction(row, "sale", include_customer=user.role == "owner")
        for row in sales
    ]
    workspace_data = {
        "medicines": [
            _jsonable_medicine(row, include_sales=user.role == "owner")
            for row in medicines
        ],
        "sales": sale_rows,
        "purchases": [_jsonable_transaction(row, "purchase") for row in purchases],
    }
    if user.role == "owner":
        workspace_data.update({row.collection: row.payload for row in collections})
    else:
        workspace_data = _staff_workspace_data(workspace_data, staff_permissions)
    _audit(
        db,
        user.uid,
        user.actor_uid or user.uid,
        "workspace.read",
        record_count=(
            len(medicines)
            + len(sales)
            + len(purchases)
            + sum(len(row.payload) for row in collections)
        ),
    )
    db.commit()
    return {
        "store": {"store_name": store.store_name},
        "staff_permissions": list(staff_permissions) if user.role == "staff" else None,
        "privacy": {
            "customer_retention_months": settings.customer_retention_months,
            "transaction_retention_months": settings.transaction_retention_months,
            "privacy_contact_email": settings.privacy_contact_email,
        } if settings is not None else None,
        "data": workspace_data,
    }


@app.put("/api/workspace/{collection}")
def save_workspace_collection(
    collection: CollectionName,
    body: WorkspaceCollectionInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, str]:
    _ensure_store(db, user)
    _reject_sensitive_workspace_fields(body.payload)
    if len(str(body.model_dump_json())) > 1_000_000:
        raise HTTPException(status_code=413, detail="Collection payload is too large.")
    row = db.get(WorkspaceCollection, (user.uid, collection))
    if row is None:
        row = WorkspaceCollection(owner_id=user.uid, collection=collection, payload=body.payload)
        db.add(row)
    else:
        row.payload = body.payload
    _audit(db, user.uid, user.actor_uid or user.uid, "workspace.collection.updated", collection, len(body.payload))
    db.commit()
    return {"status": "saved"}


@app.post("/api/medicines", status_code=status.HTTP_201_CREATED)
def create_medicine(
    body: MedicineInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    _ensure_store(db, user)
    if user.role == "staff" and (
        body.public_listed or body.prescription_required or body.storage_type is not None
    ):
        raise HTTPException(
            status_code=403,
            detail="Only the store owner can publish medicines, set prescription requirements, or set storage handling.",
        )
    values = body.model_dump(exclude={"label_information"})
    values["label_information"] = (
        _build_label_information(body.label_information)
        if body.label_information
        else None
    )
    medicine = Medicine(owner_id=user.uid, **values)
    db.add(medicine)
    db.flush()
    _audit(db, user.uid, user.actor_uid or user.uid, "medicine.created", "medicines", 1)
    db.commit()
    return _jsonable_medicine(medicine)


async def _read_product_image_upload(request: Request) -> tuple[bytes, str]:
    content_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if content_type not in PRODUCT_IMAGE_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Choose a JPEG, PNG, or WebP product photo.",
        )
    try:
        content_length = int(request.headers.get("content-length", "0"))
    except ValueError as error:
        raise HTTPException(status_code=400, detail="Invalid product photo size.") from error
    if content_length > MAX_PRODUCT_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Product photos must be no larger than 5 MB.")

    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > MAX_PRODUCT_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Product photos must be no larger than 5 MB.")
    if not content:
        raise HTTPException(status_code=422, detail="Choose a non-empty product photo.")
    return bytes(content), content_type


@app.put("/api/medicines/{medicine_id}/image")
async def upload_medicine_image(
    medicine_id: int,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Only the store owner can upload public product photos.")
    medicine = db.scalar(
        select(Medicine)
        .where(Medicine.owner_id == user.uid, Medicine.id == medicine_id)
        .with_for_update()
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    if not medicine.public_listed:
        raise HTTPException(
            status_code=409,
            detail="List this medicine in the public store before adding its product photo.",
        )

    image_data, content_type = await _read_product_image_upload(request)
    try:
        normalized_image = normalize_product_image(image_data, content_type)
    except ProductImageValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    try:
        new_object_name = save_product_image(user.uid, medicine_id, normalized_image)
    except ProductImageStorageError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    previous_object_name = medicine.image_object_name
    medicine.image_object_name = new_object_name
    _audit(db, user.uid, user.actor_uid or user.uid, "medicine.image.uploaded", "medicines", 1)
    try:
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        try:
            delete_product_image(new_object_name)
        except ProductImageStorageError:
            logger.exception("Could not clean up an uncommitted medicine image for medicine %s", medicine_id)
        raise HTTPException(
            status_code=503,
            detail="The product photo was uploaded, but its inventory record could not be saved. Check the store API before retrying.",
        ) from error

    result = _jsonable_medicine(medicine)
    if previous_object_name and previous_object_name != new_object_name:
        try:
            delete_product_image(previous_object_name)
        except ProductImageStorageError:
            logger.exception("Could not remove replaced medicine image for medicine %s", medicine_id)
            result["image_cleanup_warning"] = (
                "The new product photo was saved, but the previous photo could not be removed from cloud storage."
            )
    return result


@app.delete("/api/medicines/{medicine_id}/image")
def delete_medicine_image(
    medicine_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Only the store owner can remove public product photos.")
    medicine = db.scalar(
        select(Medicine)
        .where(Medicine.owner_id == user.uid, Medicine.id == medicine_id)
        .with_for_update()
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    previous_object_name = medicine.image_object_name
    medicine.image_object_name = None
    _audit(db, user.uid, user.actor_uid or user.uid, "medicine.image.deleted", "medicines", 1)
    db.commit()

    result = _jsonable_medicine(medicine)
    if previous_object_name:
        try:
            delete_product_image(previous_object_name)
        except ProductImageStorageError:
            logger.exception("Could not remove medicine image for medicine %s", medicine_id)
            result["image_cleanup_warning"] = (
                "The photo was removed from the listing, but could not be deleted from cloud storage."
            )
    return result


@app.put("/api/medicines/{medicine_id}")
def update_medicine(
    medicine_id: int,
    body: MedicineInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    medicine = db.scalar(
        select(Medicine)
        .where(Medicine.owner_id == user.uid, Medicine.id == medicine_id)
        .with_for_update()
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    reserved_qty = _medicine_reserved_qty(medicine)
    if body.stock < reserved_qty:
        raise HTTPException(
            status_code=409,
            detail=f"Stock cannot be reduced below {reserved_qty} units reserved for orders.",
        )
    if user.role == "staff" and (
        body.public_listed != medicine.public_listed
        or body.prescription_required != medicine.prescription_required
        or body.storage_type != getattr(medicine, "storage_type", None)
    ):
        raise HTTPException(
            status_code=403,
            detail="Only the store owner can change public listings, prescription requirements, or storage handling.",
        )
    image_to_remove = medicine.image_object_name if not body.public_listed else None
    if image_to_remove:
        medicine.image_object_name = None
    for key, value in body.model_dump(exclude={"label_information"}).items():
        setattr(medicine, key, value)
    if "label_information" in body.model_fields_set:
        medicine.label_information = (
            _build_label_information(body.label_information)
            if body.label_information
            else None
        )
    _audit(db, user.uid, user.actor_uid or user.uid, "medicine.updated", "medicines", 1)
    db.commit()
    result = _jsonable_medicine(medicine)
    if image_to_remove:
        try:
            delete_product_image(image_to_remove)
        except ProductImageStorageError:
            logger.exception("Could not remove unlisted medicine image for medicine %s", medicine_id)
            result["image_cleanup_warning"] = (
                "The medicine was unlisted, but its product photo could not be removed from cloud storage."
            )
    return result


@app.delete("/api/medicines/{medicine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_medicine(
    medicine_id: int,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> Response:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Only the store owner can remove medicines.")
    medicine = db.scalar(
        select(Medicine)
        .where(Medicine.owner_id == user.uid, Medicine.id == medicine_id)
        .with_for_update()
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    if _medicine_reserved_qty(medicine):
        raise HTTPException(
            status_code=409,
            detail="This medicine cannot be deleted while stock is reserved for customer orders.",
        )
    if medicine.image_object_name:
        try:
            delete_product_image(medicine.image_object_name)
        except ProductImageStorageError as error:
            raise HTTPException(
                status_code=503,
                detail="The medicine was not removed because its public product photo could not be deleted.",
            ) from error
    db.delete(medicine)
    _audit(db, user.uid, user.actor_uid or user.uid, "medicine.deleted", "medicines", 1)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/transactions", status_code=status.HTTP_201_CREATED)
def record_transaction(
    body: TransactionInput,
    user: Annotated[AuthenticatedUser, Depends(require_staff_permission("sales"))],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    if user.role == "staff":
        if "sales" not in (user.staff_permissions or ()):
            raise HTTPException(status_code=403, detail="The store owner has not granted sales access.")
        if body.type != "sale":
            raise HTTPException(status_code=403, detail="Sales staff cannot record purchases.")
        if body.customer or body.phone or body.customerConsent:
            raise HTTPException(status_code=403, detail="Sales staff cannot access or record customer details.")
    if body.gst_slab is not None and body.type != "sale":
        raise HTTPException(status_code=422, detail="A GST slab can only be attached to a sale.")
    if body.gst_slab is not None and user.role != "owner":
        raise HTTPException(status_code=403, detail="Only the store owner can record a GST slab.")
    _ensure_store(db, user)
    medicine = db.scalar(
        select(Medicine)
        .where(Medicine.owner_id == user.uid, Medicine.id == body.medicineId)
        .with_for_update()
    )
    if medicine is None:
        raise HTTPException(status_code=404, detail="Medicine not found.")
    if body.type == "sale" and medicine.prescription_required:
        if user.role != "owner":
            raise HTTPException(
                status_code=403,
                detail="Only the store owner can record a prescription-required sale after pharmacist review.",
            )
        if not body.pharmacistReviewCompleted:
            raise HTTPException(
                status_code=422,
                detail="A responsible pharmacist must review prescription requirements and eligibility for sale.",
            )
    settings = db.get(PrivacySettings, user.uid) if user.role == "owner" else None
    customer_name = (body.customer or "").strip() or None
    customer_phone = (body.phone or "").strip() or None
    if body.type == "sale" and (customer_name or customer_phone):
        if not body.customerConsent:
            raise HTTPException(status_code=422, detail="Explicit customer consent is required.")
        if settings is None or not settings.privacy_contact_email:
            raise HTTPException(status_code=422, detail="Configure a privacy contact before saving customer details.")
    if (
        body.type == "sale"
        and medicine.stock - _medicine_reserved_qty(medicine) < body.quantity
    ):
        raise HTTPException(status_code=422, detail="Insufficient stock.")

    total = (body.unitPrice * body.quantity).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    now = datetime.now(timezone.utc)
    reference = f"#{'VM' if body.type == 'sale' else 'PO'}-{now.strftime('%y%m%d%H%M%S%f')}"
    if body.type == "sale":
        customer_id = None
        if customer_name or customer_phone:
            phone_digits = re.sub(r"\D", "", customer_phone or "")
            customer_lookup = (
                Customer.phone_digits == phone_digits
                if phone_digits
                else Customer.name_normalized == (customer_name or "").casefold()
            )
            customer = db.scalar(
                select(Customer).where(Customer.owner_id == user.uid, customer_lookup)
            )
            if customer is None:
                customer = Customer(
                    owner_id=user.uid,
                    name=customer_name,
                    phone=customer_phone,
                    consent_at=now,
                    consent_notice_version="2026-12-05-v2",
                )
                db.add(customer)
                db.flush()
            else:
                customer.name = customer_name
                customer.phone = customer_phone
                customer.consent_at = now
                customer.consent_notice_version = "2026-12-05-v2"
            customer_id = customer.id
        medicine.stock -= body.quantity
        medicine.sales += body.quantity
        transaction = Sale(
            owner_id=user.uid,
            reference=reference,
            medicine_id=medicine.id,
            medicine_name=medicine.name,
            company=medicine.company,
            quantity=body.quantity,
            unit_price=body.unitPrice,
            amount=total,
            gst_slab=body.gst_slab,
            customer_id=customer_id,
        )
        db.add(transaction)
        kind = "sale"
    else:
        medicine.stock += body.quantity
        if body.batch_number:
            medicine.batch_number = body.batch_number.strip().upper()
        if body.batch_expiry_date:
            medicine.batch_expiry_date = body.batch_expiry_date
        transaction = Purchase(
            owner_id=user.uid,
            reference=reference,
            medicine_id=medicine.id,
            medicine_name=medicine.name,
            company=medicine.company,
            quantity=body.quantity,
            unit_price=body.unitPrice,
            amount=total,
            batch_number=(
                body.batch_number.strip().upper()
                if body.batch_number
                else None
            ),
            batch_expiry_date=body.batch_expiry_date,
        )
        db.add(transaction)
        kind = "purchase"
    db.flush()
    _audit(db, user.uid, user.actor_uid or user.uid, f"transaction.{kind}.created", kind + "s", 1)
    db.commit()
    return {
        "transaction": _jsonable_transaction(transaction, kind),
        "medicine": _jsonable_medicine(medicine, include_sales=user.role == "owner"),
    }


@app.get("/api/privacy")
def get_privacy(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    _ensure_store(db, user)
    settings = db.get(PrivacySettings, user.uid)
    audit = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.owner_id == user.uid)
        .order_by(AuditEvent.created_at.desc())
        .limit(100)
    ).all()
    requests = db.scalars(
        select(PrivacyRequestLog)
        .where(PrivacyRequestLog.owner_id == user.uid)
        .order_by(PrivacyRequestLog.completed_at.desc())
        .limit(50)
    ).all()
    return {
        "settings": {
            "customer_retention_months": settings.customer_retention_months,
            "transaction_retention_months": settings.transaction_retention_months,
            "privacy_contact_email": settings.privacy_contact_email,
        },
        "audit": [
            {
                "id": item.id,
                "event_type": item.event_type,
                "collection": item.collection,
                "record_count": item.record_count,
                "created_at": item.created_at.isoformat(),
            }
            for item in audit
        ],
        "requests": [
            {
                "id": item.id,
                "request_type": item.request_type,
                "verification_method": item.verification_method,
                "records_anonymized": item.records_anonymized,
                "completed_at": item.completed_at.isoformat(),
            }
            for item in requests
        ],
    }


@app.put("/api/privacy")
def save_privacy(
    body: PrivacySettingsInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, str]:
    _ensure_store(db, user)
    settings = db.get(PrivacySettings, user.uid)
    settings.customer_retention_months = body.customer_retention_months
    settings.transaction_retention_months = body.transaction_retention_months
    settings.privacy_contact_email = body.privacy_contact_email
    _audit(db, user.uid, user.actor_uid or user.uid, "privacy.settings.updated")
    db.commit()
    return {"status": "saved"}


@app.post("/api/privacy/customer-export")
def export_customer(
    body: CustomerRequestInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> list[dict[str, Any]]:
    if not body.identity_verified:
        raise HTTPException(status_code=422, detail="Verify the customer's identity before exporting.")
    phone = "".join(char for char in (body.phone or "") if char.isdigit())
    name = (body.name or "").strip().casefold()
    if not phone and not name:
        raise HTTPException(status_code=422, detail="Enter the customer name or phone.")
    query = select(Sale).where(Sale.owner_id == user.uid)
    if phone:
        query = query.join(Customer).where(Customer.phone_digits == phone)
    else:
        query = query.join(Customer).where(Customer.name_normalized == name)
    rows = db.scalars(query.order_by(Sale.created_at.desc())).all()
    db.add(
        PrivacyRequestLog(
            owner_id=user.uid,
            request_type="customer_export",
            verification_method=body.verification_method,
            records_anonymized=0,
        )
    )
    _audit(db, user.uid, user.actor_uid or user.uid, "privacy.customer_export.created", "sales", len(rows))
    db.commit()
    return [_jsonable_transaction(row, "sale") for row in rows]


@app.post("/api/privacy/customer-erasure")
def erase_customer(
    body: CustomerRequestInput,
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, int]:
    if not body.identity_verified:
        raise HTTPException(status_code=422, detail="Verify the customer's identity before erasing.")
    phone = "".join(char for char in (body.phone or "") if char.isdigit())
    name = (body.name or "").strip().casefold()
    if not phone and not name:
        raise HTTPException(status_code=422, detail="Enter the customer name or phone.")
    query = select(Customer).where(Customer.owner_id == user.uid)
    query = query.where(Customer.phone_digits == phone) if phone else query.where(Customer.name_normalized == name)
    customers = db.scalars(query.with_for_update()).all()
    count = 0
    for customer in customers:
        customer.name = None
        customer.phone = None
        customer.erased_at = datetime.now(timezone.utc)
        for sale in customer.sales:
            sale.customer_data_anonymized_at = customer.erased_at
            count += 1
    db.add(
        PrivacyRequestLog(
            owner_id=user.uid,
            request_type="customer_erasure",
            verification_method=body.verification_method,
            records_anonymized=count,
        )
    )
    db.add(
        AuditEvent(
            owner_id=user.uid,
            actor_id=user.actor_uid or user.uid,
            event_type="privacy.customer_erasure.completed",
            collection="sales",
            record_count=count,
            verification_method=body.verification_method,
        )
    )
    db.commit()
    return {"records_anonymized": count}


@app.get("/api/privacy/export")
def export_store(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, Any]:
    store = _ensure_store(db, user)
    settings = db.get(PrivacySettings, user.uid)
    medicines = db.scalars(select(Medicine).where(Medicine.owner_id == user.uid)).all()
    customers = db.scalars(
        select(Customer).where(Customer.owner_id == user.uid).order_by(Customer.id)
    ).all()
    sales = db.scalars(
        select(Sale).where(Sale.owner_id == user.uid).order_by(Sale.created_at.desc())
    ).all()
    purchases = db.scalars(
        select(Purchase).where(Purchase.owner_id == user.uid).order_by(Purchase.created_at.desc())
    ).all()
    collections = db.scalars(
        select(WorkspaceCollection).where(WorkspaceCollection.owner_id == user.uid)
    ).all()
    audit = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.owner_id == user.uid)
        .order_by(AuditEvent.created_at.desc())
    ).all()
    requests = db.scalars(
        select(PrivacyRequestLog)
        .where(PrivacyRequestLog.owner_id == user.uid)
        .order_by(PrivacyRequestLog.completed_at.desc())
    ).all()
    _audit(
        db,
        user.uid,
        user.actor_uid or user.uid,
        "privacy.store_export.created",
        "workspace",
        len(medicines)
        + len(customers)
        + len(sales)
        + len(purchases)
        + sum(len(row.payload) for row in collections),
    )
    db.commit()
    return {
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "store": {"store_name": store.store_name, "account_email": user.email},
        "privacy": {
            "settings": {
                "customer_retention_months": settings.customer_retention_months,
                "transaction_retention_months": settings.transaction_retention_months,
                "privacy_contact_email": settings.privacy_contact_email,
            },
            "audit_history": [
                {
                    "event_type": item.event_type,
                    "collection": item.collection,
                    "record_count": item.record_count,
                    "created_at": item.created_at.isoformat(),
                }
                for item in audit
            ],
            "requests": [
                {
                    "request_type": item.request_type,
                    "verification_method": item.verification_method,
                    "records_anonymized": item.records_anonymized,
                    "completed_at": item.completed_at.isoformat(),
                }
                for item in requests
            ],
        },
        "data": {
            "medicines": [_jsonable_medicine(row) for row in medicines],
            "customers": [
                {
                    "id": item.id,
                    "name": item.name,
                    "phone": item.phone,
                    "consent_at": item.consent_at.isoformat(),
                    "consent_notice_version": item.consent_notice_version,
                    "erased_at": item.erased_at.isoformat() if item.erased_at else None,
                }
                for item in customers
            ],
            "sales": [_jsonable_transaction(row, "sale") for row in sales],
            "purchases": [_jsonable_transaction(row, "purchase") for row in purchases],
            **{row.collection: row.payload for row in collections},
        },
    }


@app.get("/api/insights")
def get_insights(
    user: Annotated[AuthenticatedUser, Depends(require_owner)],
    db: Session = Depends(get_tenant_db),
) -> dict[str, list[dict[str, str]]]:
    medicines = db.scalars(select(Medicine).where(Medicine.owner_id == user.uid)).all()
    return {
        "insights": build_insights(
            [
                {"name": row.name, "stock": row.stock, "units_sold": row.sales}
                for row in medicines
            ]
        )
    }
