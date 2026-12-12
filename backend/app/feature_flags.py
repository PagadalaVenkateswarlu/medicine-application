"""Server-side feature flags for capabilities that are not enabled by default."""

from __future__ import annotations

import os

from fastapi import HTTPException


FEATURE_ENV_VARS = {
    "ai_chat": "FEATURE_AI_CHAT",
    "prescription_scan": "FEATURE_PRESCRIPTION_SCAN",
    "medication_reminders": "FEATURE_MEDICATION_REMINDERS",
    "medical_reports": "FEATURE_MEDICAL_REPORTS",
    "interaction_checker": "FEATURE_INTERACTION_CHECKER",
    "symptom_check": "FEATURE_SYMPTOM_CHECK",
    "family_profiles": "FEATURE_FAMILY_PROFILES",
    "medicine_box_scan": "FEATURE_MEDICINE_BOX_SCAN",
    "alternatives": "FEATURE_ALTERNATIVES",
    "health_tracker": "FEATURE_HEALTH_TRACKER",
    "care_access": "FEATURE_CARE_ACCESS",
    "user_friendly_polish": "FEATURE_USER_FRIENDLY_POLISH",
    "claude_catalog_match": "FEATURE_CLAUDE_CATALOG_MATCH",
    "emergency_card": "FEATURE_EMERGENCY_CARD",
    "medicine_cabinet": "FEATURE_MEDICINE_CABINET",
    "caregiver_alerts": "FEATURE_CAREGIVER_ALERTS",
    "owner_insights": "FEATURE_OWNER_INSIGHTS",
    "optional_extras": "FEATURE_OPTIONAL_EXTRAS",
    "agent_platform": "FEATURE_AGENT_PLATFORM",
    "availability_agent": "FEATURE_AVAILABILITY_AGENT",
    "concierge_agent": "FEATURE_CONCIERGE_AGENT",
    "rag_answers": "FEATURE_RAG_ANSWERS",
    "order_recovery_agent": "FEATURE_ORDER_RECOVERY_AGENT",
    "pharmacist_copilot": "FEATURE_PHARMACIST_COPILOT",
    "agent_evals": "FEATURE_AGENT_EVALS",
    "advanced_security": "FEATURE_ADVANCED_SECURITY",
    "medicine_recall_admin": "FEATURE_MEDICINE_RECALL_ADMIN",
    "clinic_verification_mock": "FEATURE_CLINIC_VERIFICATION_MOCK",
    "mobile_apps": "FEATURE_MOBILE_APPS",
    "teleconsultation": "FEATURE_TELECONSULTATION",
    "lab_requests": "FEATURE_LAB_REQUESTS",
    "health_records": "FEATURE_HEALTH_RECORDS",
    "insurance_precheck": "FEATURE_INSURANCE_PRECHECK",
    "dose_scheduler": "FEATURE_DOSE_SCHEDULER",
    "home_vitals": "FEATURE_HOME_VITALS",
    "payments": "FEATURE_PAYMENTS",
    "subscriptions": "FEATURE_SUBSCRIPTIONS",
    "delivery_tracking": "FEATURE_DELIVERY_TRACKING",
    "vision_scanner": "FEATURE_VISION_SCANNER",
    "logistics": "FEATURE_LOGISTICS",
    "erp_sync": "FEATURE_ERP_SYNC",
    "abdm_health_vault": "FEATURE_ABDM_HEALTH_VAULT",
    "clinic_pad": "FEATURE_CLINIC_PAD",
    "push_notifications": "FEATURE_PUSH_NOTIFICATIONS",
    "self_erasure": "FEATURE_SELF_ERASURE",
    "pharmacy_os": "FEATURE_PHARMACY_OS",
    "compliance_workflows": "FEATURE_COMPLIANCE_WORKFLOWS",
    "ai_expansion": "FEATURE_AI_EXPANSION",
    "p1_safety_rules": "FEATURE_P1_SAFETY_RULES",
}

_TRUE_VALUES = frozenset({"1", "true", "yes", "on"})
_FALSE_VALUES = frozenset({"0", "false", "no", "off", ""})
# These endpoints perform only authenticated, customer-scoped reads and use
# reviewed local support text. Deployments may still explicitly disable them.
_SAFE_SUPPORT_DEFAULTS = frozenset({"FEATURE_AGENT_PLATFORM", "FEATURE_RAG_ANSWERS"})
_SYNTHETIC_ONLY_FEATURES = frozenset(
    {
        "prescription_scan",
        "clinic_verification_mock",
        "clinic_pad",
        "p1_safety_rules",
    }
)
_LOCAL_SYNTHETIC_FEATURE_DEFAULTS = frozenset(
    {
        "pharmacy_os",
        "teleconsultation",
        "lab_requests",
        "health_records",
        "insurance_precheck",
        "dose_scheduler",
        "home_vitals",
        "payments",
        "subscriptions",
        "delivery_tracking",
        "vision_scanner",
        "logistics",
        "erp_sync",
        "abdm_health_vault",
        "clinic_pad",
        "push_notifications",
        "self_erasure",
        "compliance_workflows",
        "mobile_apps",
        "ai_expansion",
        "medicine_cabinet",
        "medicine_recall_admin",
        "clinic_verification_mock",
        "prescription_scan",
        "p1_safety_rules",
        "alternatives",
        "care_access",
        "interaction_checker",
        "symptom_check",
        "family_profiles",
        "caregiver_alerts",
        "optional_extras",
        "agent_platform",
        "availability_agent",
        "concierge_agent",
        "rag_answers",
        "order_recovery_agent",
        "pharmacist_copilot",
        "agent_evals",
    }
)


def _environment_flag_enabled(name: str) -> bool:
    default = "true" if name in _SAFE_SUPPORT_DEFAULTS else "false"
    return os.environ.get(name, default).strip().casefold() in _TRUE_VALUES


def synthetic_staging_configured() -> bool:
    if os.environ.get("APP_ENV", "production").strip().casefold() != "staging":
        return False
    test_user_ids = {
        value.strip()
        for value in os.environ.get("SYNTHETIC_TEST_USER_IDS", "").split(",")
        if value.strip()
    }
    return (
        _environment_flag_enabled("ALLOW_SYNTHETIC_DATA")
        and bool(test_user_ids)
        and not any(
            value.startswith(("__REQUIRED_", "YOUR_"))
            for value in test_user_ids
        )
    )


def synthetic_test_environment() -> bool:
    environment = os.environ.get("APP_ENV", "production").strip().casefold()
    return environment == "development" or synthetic_staging_configured()


def require_synthetic_test_identity(user: object) -> None:
    """Restrict staging-only synthetic records to explicitly listed test accounts."""
    if not synthetic_test_environment():
        raise HTTPException(
            status_code=404,
            detail="Synthetic test workflows are not available in this environment.",
        )
    if os.environ.get("APP_ENV", "production").strip().casefold() != "staging":
        return
    actor_uid = getattr(user, "actor_uid", None) or getattr(user, "uid", None)
    test_user_ids = {
        value.strip()
        for value in os.environ.get("SYNTHETIC_TEST_USER_IDS", "").split(",")
        if value.strip()
    }
    if not isinstance(actor_uid, str) or actor_uid not in test_user_ids:
        raise HTTPException(
            status_code=403,
            detail="This account is not authorized for synthetic staging data.",
        )


def require_staging_synthetic_identity(user: object) -> None:
    if os.environ.get("APP_ENV", "production").strip().casefold() == "staging":
        require_synthetic_test_identity(user)


class FeatureFlagConfigurationError(RuntimeError):
    """Raised when a feature flag has an unsupported configured value."""


def feature_enabled(name: str) -> bool:
    try:
        variable = FEATURE_ENV_VARS[name]
    except KeyError as error:
        raise KeyError(f"Unknown feature flag: {name}") from error

    local_mock_default = (
        os.environ.get("APP_ENV", "production").strip().casefold() == "development"
        and name in _LOCAL_SYNTHETIC_FEATURE_DEFAULTS
    )
    default = (
        "true"
        if variable in _SAFE_SUPPORT_DEFAULTS or local_mock_default
        else "false"
    )
    raw_value = os.environ.get(variable, default).strip().casefold()
    if raw_value in _TRUE_VALUES:
        if name in _SYNTHETIC_ONLY_FEATURES and not synthetic_test_environment():
            return False
        return True
    if raw_value in _FALSE_VALUES:
        return False
    raise FeatureFlagConfigurationError(
        f"{variable} must be a boolean value (true or false)."
    )


def feature_flags() -> dict[str, bool]:
    return {name: feature_enabled(name) for name in FEATURE_ENV_VARS}


def require_feature(name: str) -> None:
    if not feature_enabled(name):
        raise HTTPException(status_code=404, detail="This feature is not available.")
