"""Check deployment-region and local-only settings before image builds."""

from __future__ import annotations

import argparse
import os
import re
import sys
from collections.abc import Mapping
from pathlib import Path
from urllib.parse import urlsplit


EXPECTED_REGION = "asia-south1"
REQUIRED_DEPLOYMENT_MANIFESTS = (
    "00-namespace.yaml",
    "10-config.yaml",
    "20-secret-manager.yaml",
    "21-migration-secrets.yaml",
    "22-retention-secrets.yaml",
    "30-frontend.yaml",
    "35-schema-migration.yaml",
    "40-api.yaml",
    "45-retention-cronjob.yaml",
    "49-backend-security.yaml",
    "50-ingress.yaml",
    "kustomization.yaml",
)
REGISTRY_FILES = (
    "cloudbuild.yaml",
    "deploy/k8s/30-frontend.yaml",
    "deploy/k8s/35-schema-migration.yaml",
    "deploy/k8s/40-api.yaml",
    "deploy/k8s/45-retention-cronjob.yaml",
)
CLOUD_SQL_FILES = (
    "deploy/k8s/35-schema-migration.yaml",
    "deploy/k8s/40-api.yaml",
    "deploy/k8s/45-retention-cronjob.yaml",
)
PRODUCTION_FORBIDDEN_FLAGS = (
    "DEV_AUTH_BYPASS",
    "VITE_DEV_AUTH_BYPASS",
    "VITE_DEMO_BUILD",
    "VITE_LOCAL_DEMO_DATA",
    "ALLOW_SYNTHETIC_DATA",
    "RETENTION_POLICY_APPROVED",
)
_REGISTRY_REGION = re.compile(r"([a-z0-9-]+)-docker\.pkg\.dev/")
_CLOUD_SQL_REGION = re.compile(
    r"(?:__REQUIRED_PROJECT_ID__|[a-z][a-z0-9-]{4,28}[a-z0-9]):"
    r"([^:\s]+):"
    r"(?:__REQUIRED_CLOUD_SQL_INSTANCE__|[a-z][a-z0-9-]+)"
)
_UNRESOLVED_PLACEHOLDER = re.compile(
    r"__REQUIRED_[A-Z0-9_]+__|\bYOUR_[A-Z0-9_]+\b"
)
_ENABLED_VALUES = frozenset({"1", "true", "yes", "on"})
_RELEASE_MIGRATION_START = "20261231_0042"
_RELEASE_MIGRATION_RUNTIME_TABLES = {
    "20261231_0042": ("medicines", "online_orders"),
    "20270101_0043": ("sales",),
    "20270102_0044": ("sales", "purchases", "medicine_batches"),
}
_MIGRATION_REVISION = re.compile(r"""(?m)^revision\s*=\s*['"]([^'"]+)['"]""")
FORBIDDEN_PAYMENT_BRAND_NAMES = re.compile(
    r"\b(?:PhonePe|GPay|Google Pay|Paytm|Razorpay|Mastercard|Visa|RuPay|BHIM)\b",
    re.I,
)


def _frontend_payment_brand_errors(root: Path) -> list[str]:
    errors: list[str] = []
    src = root / "src"
    if not src.is_dir():
        return []
    for path in sorted(src.rglob("*")):
        if path.is_file() and path.suffix.lower() == ".jsx":
            for match in FORBIDDEN_PAYMENT_BRAND_NAMES.findall(path.read_text(encoding="utf-8")):
                errors.append(
                    f"{path}: forbidden third-party payment brand/name {match!r}."
                )
    return errors


def _community_feedback_migration_errors(root: Path) -> list[str]:
    errors: list[str] = []
    migrations_dir = root / "backend/migrations/versions"
    if not migrations_dir.is_dir():
        return []
    migration_files = [
        path for path in migrations_dir.glob("*.py")
        if "community_feedback" in path.name
    ]
    if not migration_files:
        return ["Community feedback migration is missing."]
    exact = migrations_dir / "20261227_0037_community_feedback.py"
    if not exact.is_file():
        errors.append("Expected migration filename is missing: 20261227_0037_community_feedback.py.")
    for path in migration_files:
        text = path.read_text(encoding="utf-8")
        if "FORCE ROW LEVEL SECURITY" not in text:
            errors.append(f"{path}: community_feedback must enable FORCE ROW LEVEL SECURITY.")
    return errors


def _release_migration_security_errors(root: Path) -> list[str]:
    migrations_dir = root / "backend/migrations/versions"
    if not migrations_dir.is_dir():
        return [f"Required migration directory is missing: {migrations_dir}."]

    errors: list[str] = []
    release_migrations = 0
    for path in sorted(migrations_dir.glob("*.py")):
        contents = path.read_text(encoding="utf-8")
        revision_match = _MIGRATION_REVISION.search(contents)
        if not revision_match or revision_match.group(1) < _RELEASE_MIGRATION_START:
            continue

        revision = revision_match.group(1)
        release_migrations += 1
        if "FORCE ROW LEVEL SECURITY" not in contents:
            errors.append(f"{path}: migration must force row-level security.")
        if not re.search(
            r"\bGRANT\b[^;\n]*\bTO\s+app_runtime\b",
            contents,
            flags=re.IGNORECASE,
        ):
            errors.append(f"{path}: migration must explicitly grant required access to app_runtime.")

        for table in _RELEASE_MIGRATION_RUNTIME_TABLES.get(revision, ()):
            grant_pattern = (
                rf"\bGRANT\b[^;\n]*\bON\s+(?:public\.)?"
                rf"{re.escape(table)}\s+TO\s+app_runtime\b"
            )
            if not re.search(grant_pattern, contents, flags=re.IGNORECASE):
                errors.append(
                    f"{path}: app_runtime grant for public.{table} is missing."
                )

    if release_migrations == 0:
        errors.append(
            f"{migrations_dir}: no release migrations at or after "
            f"{_RELEASE_MIGRATION_START} were found."
        )
    return errors


def _section_values(text: str, section: str) -> dict[str, list[str]]:
    lines = text.splitlines()
    section_start = next(
        (index for index, line in enumerate(lines) if line == f"{section}:"),
        None,
    )
    if section_start is None:
        return {}

    values: dict[str, list[str]] = {}
    for line in lines[section_start + 1 :]:
        if line and not line[0].isspace():
            break
        match = re.fullmatch(r"  ([A-Za-z0-9_]+):[ \t]*(.*?)[ \t]*", line)
        if match:
            values.setdefault(match.group(1), []).append(
                _unquote(match.group(2))
            )
    return values


def _unquote(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
        return value[1:-1]
    return value


def _enabled(value: str) -> bool:
    return _unquote(value.strip()).casefold() in _ENABLED_VALUES


def _is_https_origin(value: str) -> bool:
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError:
        return False
    return (
        parsed.scheme == "https"
        and bool(parsed.hostname)
        and parsed.username is None
        and parsed.password is None
        and parsed.path == ""
        and not parsed.query
        and not parsed.fragment
        and (port is None or 1 <= port <= 65535)
    )


def _deployment_local_mode_errors(path: Path) -> list[str]:
    errors: list[str] = []
    lines = path.read_text(encoding="utf-8").splitlines()
    for index, line in enumerate(lines):
        direct_setting = re.match(
            r"^\s*(DEV_AUTH_BYPASS|VITE_DEV_AUTH_BYPASS|VITE_DEMO_BUILD|VITE_LOCAL_DEMO_DATA|ALLOW_SYNTHETIC_DATA|RETENTION_POLICY_APPROVED):\s*(.*?)\s*$",
            line,
        )
        if direct_setting and _enabled(direct_setting.group(2)):
            errors.append(
                f"{path}: {direct_setting.group(1)} must not be enabled."
            )
            continue

        env_setting = re.match(r"^\s*-\s*name:\s*(\S+)\s*$", line)
        if not env_setting or env_setting.group(1) not in PRODUCTION_FORBIDDEN_FLAGS:
            continue
        for following_line in lines[index + 1 :]:
            if re.match(r"^\s*-\s*name:", following_line):
                break
            value_setting = re.match(r"^\s*value:\s*(.*?)\s*$", following_line)
            if value_setting and _enabled(value_setting.group(1)):
                errors.append(
                    f"{path}: {env_setting.group(1)} must not be enabled."
                )
                break
    return errors


def check_release_policy(
    root: Path,
    environ: Mapping[str, str] | None = None,
) -> list[str]:
    """Return policy violations found in deployment configuration and CI env."""
    root = Path(root)
    errors: list[str] = []
    errors.extend(_frontend_payment_brand_errors(root))
    errors.extend(_community_feedback_migration_errors(root))
    errors.extend(_release_migration_security_errors(root))
    config_path = root / "deploy/k8s/10-config.yaml"
    if not config_path.is_file():
        return [f"Required deployment config is missing: {config_path}."]

    config_values = _section_values(
        config_path.read_text(encoding="utf-8"), "data"
    )
    for key, expected in (
        ("APP_ENV", "production"),
        ("VERTEX_AI_LOCATION", EXPECTED_REGION),
    ):
        values = config_values.get(key, [])
        if len(values) != 1 or values[0].casefold() != expected.casefold():
            errors.append(
                f"{config_path}: data.{key} must be set exactly once to "
                f"{expected!r}."
            )

    for relative_path in REGISTRY_FILES:
        path = root / relative_path
        if not path.is_file():
            errors.append(f"Required regional build/deployment file is missing: {path}.")
            continue
        regions = _REGISTRY_REGION.findall(path.read_text(encoding="utf-8"))
        if not regions:
            errors.append(
                f"{path}: expected a regional Artifact Registry image reference."
            )
        elif any(region != EXPECTED_REGION for region in regions):
            errors.append(
                f"{path}: Artifact Registry images must use {EXPECTED_REGION}."
            )

    for relative_path in CLOUD_SQL_FILES:
        path = root / relative_path
        if not path.is_file():
            continue
        regions = _CLOUD_SQL_REGION.findall(path.read_text(encoding="utf-8"))
        if not regions:
            errors.append(
                f"{path}: expected a regional Cloud SQL instance connection."
            )
        elif any(region != EXPECTED_REGION for region in regions):
            errors.append(
                f"{path}: Cloud SQL instances must use {EXPECTED_REGION}."
            )

    for path in sorted((root / "deploy/k8s").glob("*.yaml")):
        errors.extend(_deployment_local_mode_errors(path))

    ci_environment = os.environ if environ is None else environ
    for flag in PRODUCTION_FORBIDDEN_FLAGS:
        if _enabled(ci_environment.get(flag, "")):
            errors.append(f"CI environment must not enable {flag}.")
    if environ is None:
        for flag in ("VITE_DEMO_BUILD", "DEV_AUTH_BYPASS"):
            if ci_environment.get(flag, "").strip().casefold() != "false":
                errors.append(
                    f"CI environment must set {flag}=false."
                )
    if ci_environment.get("SYNTHETIC_TEST_USER_IDS", "").strip():
        errors.append("CI environment must not configure synthetic staging user IDs.")
    return errors


def check_deployment_readiness(root: Path) -> list[str]:
    """Check that production Kubernetes templates are fully configured."""
    root = Path(root)
    deployment_dir = root / "deploy/k8s"
    errors = check_release_policy(root, environ={})

    for filename in REQUIRED_DEPLOYMENT_MANIFESTS:
        path = deployment_dir / filename
        if not path.is_file():
            errors.append(f"Required production deployment manifest is missing: {path}.")

    if not deployment_dir.is_dir():
        return errors

    for path in sorted(deployment_dir.glob("*.yaml")):
        for placeholder in sorted(set(_UNRESOLVED_PLACEHOLDER.findall(
            path.read_text(encoding="utf-8")
        ))):
            errors.append(f"{path}: unresolved deployment placeholder {placeholder}.")

    config_path = deployment_dir / "10-config.yaml"
    if config_path.is_file():
        config_values = _section_values(
            config_path.read_text(encoding="utf-8"), "data"
        )
        for key in ("ALLOW_SYNTHETIC_DATA", "RETENTION_POLICY_APPROVED"):
            values = config_values.get(key, [])
            if len(values) != 1 or _enabled(values[0]):
                errors.append(
                    f"{config_path}: data.{key} must be set exactly once to false."
                )
        if len(config_values.get("VERIFIED_PUBLIC_STORE_IDS", [])) != 1:
            errors.append(
                f"{config_path}: data.VERIFIED_PUBLIC_STORE_IDS must be "
                "configured exactly once (it may remain empty until stores "
                "are independently verified)."
            )

        origins = config_values.get("ALLOWED_ORIGINS", [])
        configured_origins = (
            [origin.strip() for origin in origins[0].split(",")]
            if len(origins) == 1
            else []
        )
        if (
            not configured_origins
            or "*" in origins[0]
            or "https://localhost" not in configured_origins
            or not any(
                origin != "https://localhost"
                and _is_https_origin(origin)
                for origin in configured_origins
            )
        ):
            errors.append(
                f"{config_path}: data.ALLOWED_ORIGINS must contain the HTTPS "
                "production origin and https://localhost, without wildcards."
            )

        public_app_urls = config_values.get("PUBLIC_APP_URL", [])
        if (
            len(public_app_urls) != 1
            or not _is_https_origin(public_app_urls[0])
            or public_app_urls[0] not in configured_origins
        ):
            errors.append(
                f"{config_path}: data.PUBLIC_APP_URL must match the configured "
                "HTTPS production origin."
            )

    kustomization_path = deployment_dir / "kustomization.yaml"
    if kustomization_path.is_file():
        resources = re.findall(
            r"^\s*-\s*(40-api\.yaml|50-ingress\.yaml)\s*$",
            kustomization_path.read_text(encoding="utf-8"),
            flags=re.MULTILINE,
        )
        for resource in resources:
            errors.append(
                f"{kustomization_path}: {resource} must remain a separately "
                "gated deployment step."
            )

    return errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--deployment-ready",
        action="store_true",
        help="also require all production Kubernetes templates to be configured",
    )
    arguments = parser.parse_args(argv)
    repository_root = Path(__file__).resolve().parents[1]
    if arguments.deployment_ready:
        errors = check_deployment_readiness(repository_root)
    else:
        errors = check_release_policy(repository_root)
    if errors:
        heading = (
            "Production deployment readiness checks failed:"
            if arguments.deployment_ready
            else "Release policy checks failed:"
        )
        print(heading, file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    if arguments.deployment_ready:
        print(
            "Production deployment configuration checks passed "
            f"(region: {EXPECTED_REGION}; required placeholders resolved; "
            "synthetic and development-only settings disabled)."
        )
    else:
        print(
            "Release policy checks passed "
            f"(deployment region: {EXPECTED_REGION}; development auth and local demo flags: disabled)."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
