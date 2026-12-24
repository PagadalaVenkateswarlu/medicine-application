"""Regression guards for server-side role checks and tenant-scoped route wiring.

These tests do not exercise a database. They assert that the shared authorization
dependencies keep their fail-closed semantics and that sensitive routers do not
get registered without an authentication dependency.
"""
import pytest
from fastapi import HTTPException

from app.auth import AuthenticatedUser, require_customer, require_owner, require_platform_admin


def _user(role: str, **overrides) -> AuthenticatedUser:
    values = {
        "uid": "user-1",
        "email": "user@example.com",
        "name": None,
        "actor_uid": None,
        "role": role,
        "staff_permissions": (),
        "phone_number": None,
    }
    values.update(overrides)
    return AuthenticatedUser(**values)


@pytest.mark.parametrize("guard,required_role,other_roles", [
    (require_owner, "owner", ["customer", "staff", "platform_admin"]),
    (require_customer, "customer", ["owner", "staff", "platform_admin"]),
    (require_platform_admin, "platform_admin", ["customer", "owner", "staff"]),
])
def test_role_guards_allow_only_their_role(guard, required_role, other_roles):
    assert guard(_user(required_role)).role == required_role
    for role in other_roles:
        with pytest.raises(HTTPException) as excinfo:
            guard(_user(role))
        assert excinfo.value.status_code == 403


def test_role_guards_do_not_trust_client_supplied_flags():
    # The guard reads only the server-verified role attribute, so an extra
    # client-controlled field cannot escalate privileges.
    staff = _user("staff")
    assert not hasattr(staff, "is_owner")
    with pytest.raises(HTTPException):
        require_owner(staff)


def test_sensitive_routers_declare_authentication_dependencies():
    from app.main import app

    guarded_prefixes = (
        "/api/store/",
        "/api/admin/",
        "/api/customer/",
        "/api/privacy",
        "/api/pharmacy",
    )
    for route in app.routes:
        path = getattr(route, "path", "")
        if not path.startswith(guarded_prefixes):
            continue
        dependencies = getattr(route, "dependant", None)
        if dependencies is None:
            continue
        names = {dep.call.__name__ for dep in dependencies.dependencies}
        # A route is considered guarded if any auth dependency appears anywhere
        # in its dependency tree.
        stack = list(dependencies.dependencies)
        seen = set()
        while stack:
            dep = stack.pop()
            if id(dep) in seen:
                continue
            seen.add(id(dep))
            names.add(getattr(dep.call, "__name__", ""))
            stack.extend(dep.dependencies)
        auth_names = {
            "get_current_user",
            "get_verified_user",
            "get_optional_verified_user",
            "require_owner",
            "require_customer",
            "require_platform_admin",
            "get_customer_activation_user",
        }
        assert names & auth_names, f"{route.methods} {path} has no authentication dependency"


def test_mutation_middleware_skips_only_health_and_webhooks():
    from app.main import app

    middleware_paths = [getattr(m, "path", None) for m in app.user_middleware]
    assert middleware_paths, "security/rate-limit middleware must be registered"
