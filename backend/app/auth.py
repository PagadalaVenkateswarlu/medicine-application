"""Google Identity Platform ID-token verification for API requests."""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any, Optional

import firebase_admin
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth as firebase_auth

from app.permissions import DEFAULT_STAFF_PERMISSIONS

logger = logging.getLogger(__name__)
bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    uid: str
    email: str
    name: Optional[str]
    actor_uid: Optional[str] = None
    role: str = "owner"
    staff_permissions: Optional[tuple[str, ...]] = None
    phone_number: Optional[str] = None
    mfa_verified: bool = False
    pharmacist_verified: bool = False
    pharmacist_registration: Optional[str] = None


@lru_cache(maxsize=1)
def _identity_platform_app() -> firebase_admin.App:
    project_id = os.environ.get("GOOGLE_CLOUD_PROJECT")
    if not project_id:
        raise RuntimeError("GOOGLE_CLOUD_PROJECT must be configured.")
    try:
        return firebase_admin.get_app()
    except ValueError:
        return firebase_admin.initialize_app(options={"projectId": project_id})


def get_identity_platform_app() -> firebase_admin.App:
    return _identity_platform_app()


def verify_id_token(token: str) -> dict[str, Any]:
    return firebase_auth.verify_id_token(
        token, app=_identity_platform_app(), check_revoked=True
    )


def _advanced_security_mfa_required(role: str) -> bool:
    if os.environ.get("FEATURE_ADVANCED_SECURITY", "false").strip().casefold() not in {
        "1",
        "true",
        "yes",
        "on",
    }:
        return False
    if os.environ.get("ADVANCED_SECURITY_REQUIRE_MFA", "false").strip().casefold() not in {
        "1",
        "true",
        "yes",
        "on",
    }:
        return False
    configured_roles = {
        value.strip().casefold()
        for value in os.environ.get(
            "ADVANCED_SECURITY_MFA_ROLES",
            "owner,staff",
        ).split(",")
        if value.strip()
    }
    return role in configured_roles


def _mfa_claim_present(claims: dict[str, Any]) -> bool:
    firebase_claims = claims.get("firebase")
    if not isinstance(firebase_claims, dict):
        return False
    return bool(
        firebase_claims.get("sign_in_second_factor")
        or firebase_claims.get("second_factor_identifier")
    )


def _totp_mfa_claim_present(claims: dict[str, Any]) -> bool:
    firebase_claims = claims.get("firebase")
    return isinstance(firebase_claims, dict) and firebase_claims.get(
        "sign_in_second_factor"
    ) == "totp"


def _local_development_user(token: str) -> Optional[AuthenticatedUser]:
    if (
        os.environ.get("APP_ENV", "production").strip().casefold() != "development"
        or os.environ.get("DEV_AUTH_BYPASS", "").strip().casefold() != "true"
    ):
        return None

    users = {
        "local-dev-owner-session": AuthenticatedUser(
            uid="local-dev-store-owner",
            email="dev-owner@local.test",
            name="Local development store",
            actor_uid="local-dev-store-owner",
            role="owner",
        ),
        "local-dev-staff-session": AuthenticatedUser(
            uid="local-dev-store-owner",
            email="dev-sales-staff@local.test",
            name="Local development sales staff",
            actor_uid="local-dev-sales-staff",
            role="staff",
            staff_permissions=DEFAULT_STAFF_PERMISSIONS,
        ),
        "local-dev-customer-session": AuthenticatedUser(
            uid="local-dev-customer",
            email="dev-customer@local.test",
            name="Local development customer",
            actor_uid="local-dev-customer",
            role="customer",
        ),
        "local-dev-platform-admin-session": AuthenticatedUser(
            uid="local-dev-platform-admin",
            email="dev-platform-admin@local.test",
            name="Local development platform admin",
            actor_uid="local-dev-platform-admin",
            role="platform_admin",
        ),
    }
    return users.get(token)


def _get_authenticated_user(
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(bearer)],
) -> AuthenticatedUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in with a verified account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    local_user = _local_development_user(credentials.credentials)
    if local_user is not None:
        return local_user

    claims = _verify_token_claims(credentials.credentials)
    actor_uid = str(claims["uid"])
    email_claim = claims.get("email")
    email = email_claim if isinstance(email_claim, str) else ""
    firebase_claims = claims.get("firebase")
    sign_in_provider = (
        firebase_claims.get("sign_in_provider")
        if isinstance(firebase_claims, dict)
        else None
    )
    role = claims.get("store_role")
    if claims.get("platform_admin") is True:
        if sign_in_provider != "password":
            raise HTTPException(
                status_code=403,
                detail="Platform administrator access requires email and password sign-in.",
            )
        if claims.get("email_verified") is not True:
            raise HTTPException(status_code=403, detail="Verify your email address before continuing.")
        if not _mfa_claim_present(claims):
            raise HTTPException(
                status_code=403,
                detail="Multi-factor authentication is required for platform administrators.",
            )
        return AuthenticatedUser(
            uid=actor_uid,
            email=email,
            name=claims.get("name"),
            actor_uid=actor_uid,
            role="platform_admin",
            mfa_verified=True,
        )
    if role == "customer":
        if (
            sign_in_provider != "phone"
            or not isinstance(claims.get("phone_number"), str)
            or not claims["phone_number"].strip()
        ):
            raise HTTPException(
                status_code=403,
                detail="Customer access requires a verified phone sign-in.",
            )
        store_uid = actor_uid
    elif role in (None, "owner", "staff"):
        if role is None and sign_in_provider == "phone":
            raise HTTPException(
                status_code=403,
                detail="This phone account must be activated as a customer before continuing.",
            )
        if sign_in_provider != "password":
            raise HTTPException(
                status_code=403,
                detail="Store access requires email and password sign-in.",
            )
        if claims.get("email_verified") is not True:
            raise HTTPException(status_code=403, detail="Verify your email address before continuing.")
        if role == "staff":
            store_uid = claims.get("store_owner_id")
            if not isinstance(store_uid, str) or not store_uid.strip():
                raise HTTPException(status_code=403, detail="Staff account is missing its store assignment.")
        else:
            store_uid = actor_uid
            role = "owner"
    else:
        raise HTTPException(status_code=403, detail="This account is not authorized for store access.")

    if _advanced_security_mfa_required(role) and not _totp_mfa_claim_present(claims):
        raise HTTPException(
            status_code=403,
            detail="A verified TOTP authenticator is required for this privileged account.",
        )
    return AuthenticatedUser(
        uid=store_uid,
        email=email,
        name=claims.get("name"),
        actor_uid=actor_uid,
        role=role,
        phone_number=claims.get("phone_number") if role == "customer" else None,
        mfa_verified=_mfa_claim_present(claims),
        pharmacist_verified=claims.get("pharmacist_verified") is True,
        pharmacist_registration=(
            claims.get("state_council_registration")
            if isinstance(claims.get("state_council_registration"), str)
            else None
        ),
    )


def _verify_token_claims(token: str) -> dict[str, Any]:
    try:
        claims = verify_id_token(token)
    except (ValueError, firebase_admin.auth.InvalidIdTokenError, firebase_admin.auth.ExpiredIdTokenError) as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired sign-in token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error
    except firebase_admin.auth.RevokedIdTokenError as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign-in session is no longer valid.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error
    except Exception as error:
        logger.exception("Identity token verification failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity verification is temporarily unavailable.",
        ) from error
    if not isinstance(claims.get("uid"), str) or not claims["uid"].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired sign-in token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return claims


def get_current_user(
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(bearer)],
) -> AuthenticatedUser:
    return _get_authenticated_user(credentials)


def get_verified_user(
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(bearer)],
) -> AuthenticatedUser:
    return _get_authenticated_user(credentials)


def get_customer_activation_user(
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(bearer)],
) -> AuthenticatedUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in with a verified phone number.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    local_user = _local_development_user(credentials.credentials)
    if local_user is not None:
        return local_user
    claims = _verify_token_claims(credentials.credentials)
    firebase_claims = claims.get("firebase")
    if (
        not isinstance(firebase_claims, dict)
        or firebase_claims.get("sign_in_provider") != "phone"
        or not isinstance(claims.get("phone_number"), str)
        or not claims["phone_number"].strip()
    ):
        raise HTTPException(
            status_code=403,
            detail="Customer activation requires a verified phone sign-in.",
        )
    role = claims.get("store_role")
    if claims.get("platform_admin") is True or role not in (None, "customer"):
        raise HTTPException(status_code=409, detail="This account already has a role assignment.")
    email_claim = claims.get("email")
    return AuthenticatedUser(
        uid=claims["uid"],
        email=email_claim if isinstance(email_claim, str) else "",
        name=claims.get("name"),
        actor_uid=claims["uid"],
        role="unassigned" if role is None else "customer",
    )


def get_optional_verified_user(
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(bearer)],
) -> Optional[AuthenticatedUser]:
    if credentials is None:
        return None
    return _get_authenticated_user(credentials)


def require_owner(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    if user.role != "owner":
        raise HTTPException(status_code=403, detail="Only the store owner can access this service.")
    return user


def require_customer(
    user: Annotated[AuthenticatedUser, Depends(get_verified_user)],
) -> AuthenticatedUser:
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="A verified customer account is required.")
    return user


def require_platform_admin(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AuthenticatedUser:
    if user.role != "platform_admin":
        raise HTTPException(status_code=403, detail="Platform administrator access is required.")
    return user
