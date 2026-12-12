#!/usr/bin/env python3
"""Configure production Kubernetes placeholders and run the release policy gate."""

from __future__ import annotations

import argparse
import getpass
import json
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
K8S_DIR = ROOT / "deploy" / "k8s"
PLACEHOLDER_PATTERN = re.compile(r"__REQUIRED_[A-Z0-9_]+__")


def discover_placeholders() -> list[str]:
    placeholders: set[str] = set()
    for path in sorted(K8S_DIR.glob("*.yaml")):
        placeholders.update(PLACEHOLDER_PATTERN.findall(path.read_text(encoding="utf-8")))
    return sorted(placeholders)


def load_values(config_path: Path | None, placeholders: list[str]) -> dict[str, str]:
    values: dict[str, str] = {}
    if config_path is not None:
        data = json.loads(config_path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON configuration must contain a top-level object.")
        values.update({str(key): str(value).strip() for key, value in data.items()})

    if sys.stdin.isatty() and not config_path:
        print("Enter each Kubernetes placeholder value:")
        for placeholder in placeholders:
            label = placeholder.strip("_").lower()
            if "SECRET" in placeholder or "PASSWORD" in placeholder:
                value = getpass.getpass(f"{placeholder}: ")
            else:
                value = input(f"{placeholder}: ").strip()
            values[placeholder] = value

    missing = [placeholder for placeholder in placeholders if not values.get(placeholder)]
    if missing:
        raise ValueError(
            "Missing values for: " + ", ".join(missing)
        )
    return values


def replace_placeholders(values: dict[str, str]) -> list[Path]:
    changed: list[Path] = []
    for path in sorted(K8S_DIR.glob("*.yaml")):
        original = path.read_text(encoding="utf-8")
        updated = original
        for placeholder, value in values.items():
            updated = updated.replace(placeholder, value)
        if updated != original:
            path.write_text(updated, encoding="utf-8")
            changed.append(path)
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Replace deployment placeholders and verify production policy."
    )
    parser.add_argument(
        "--config",
        type=Path,
        help="JSON object mapping __REQUIRED_...__ placeholders to real values.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="List discovered placeholders without changing or prompting.",
    )
    args = parser.parse_args()

    placeholders = discover_placeholders()
    if args.dry_run:
        print("\n".join(placeholders))
        return 0

    try:
        values = load_values(args.config, placeholders)
    except (OSError, json.JSONDecodeError, ValueError) as error:
        print(f"Configuration error: {error}", file=sys.stderr)
        return 2

    changed = replace_placeholders(values)
    print(f"Updated {len(changed)} Kubernetes manifest(s).")

    policy = subprocess.run(
        [sys.executable, "scripts/check_release_policy.py", "--deployment-ready"],
        cwd=ROOT,
        check=False,
    )
    return policy.returncode


if __name__ == "__main__":
    raise SystemExit(main())
