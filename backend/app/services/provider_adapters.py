"""Small fail-closed helpers for explicitly configured provider adapters."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlsplit

import requests


class ProviderUnavailable(RuntimeError):
    pass


def adapter_mode(name: str) -> str:
    key = f"MARKET_PARITY_{name.upper()}_MODE"
    mode = os.environ.get(key)
    if mode is None:
        environment = os.environ.get("APP_ENV", "production").strip().casefold()
        mode = "synthetic" if environment in {"development", "test"} else "disabled"
    mode = mode.strip().casefold()
    if mode not in {"synthetic", "provider", "disabled"}:
        raise ProviderUnavailable(f"{key} must be synthetic, provider, or disabled.")
    return mode


def post_provider_json(name: str, payload: dict[str, object]) -> dict[str, object]:
    prefix = f"{name.upper()}_PROVIDER"
    endpoint = os.environ.get(f"{prefix}_URL", "").strip()
    token_file = os.environ.get(f"{prefix}_TOKEN_FILE", "").strip()
    parsed = urlsplit(endpoint)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.fragment
    ):
        raise ProviderUnavailable(f"{prefix}_URL must be a configured HTTPS endpoint.")
    if not token_file:
        raise ProviderUnavailable(f"{prefix}_TOKEN_FILE is not configured.")
    try:
        token = Path(token_file).read_text(encoding="utf-8").strip()
    except OSError as error:
        raise ProviderUnavailable(f"The configured {prefix} credential cannot be read.") from error
    if not token:
        raise ProviderUnavailable(f"The configured {prefix} credential is empty.")
    try:
        response = requests.post(
            endpoint,
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
            timeout=(3, 15),
            allow_redirects=False,
        )
    except requests.RequestException as error:
        raise ProviderUnavailable(f"{name} provider request failed.") from error
    if not response.ok:
        raise ProviderUnavailable(f"{name} provider returned HTTP {response.status_code}.")
    try:
        result = response.json()
    except ValueError as error:
        raise ProviderUnavailable(f"{name} provider returned invalid JSON.") from error
    if not isinstance(result, dict):
        raise ProviderUnavailable(f"{name} provider returned an invalid response.")
    return result
