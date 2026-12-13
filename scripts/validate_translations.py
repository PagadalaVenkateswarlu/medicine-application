#!/usr/bin/env python3
"""Validate safety-critical medical glossary coverage in locale JSON files."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


CRITICAL_KEYS = {
    "emergency_call",
    "dose_instruction",
    "prescriber_review",
    "pharmacist_review",
    "schedule_x_block",
    "narrow_therapeutic_index",
    "antibiotic_complete_course",
    "cold_chain_breach",
}


def flatten(mapping: dict, prefix: str = "") -> set[str]:
    keys: set[str] = set()
    for key, value in mapping.items():
        full_key = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict):
            keys.update(flatten(value, full_key))
        else:
            keys.add(full_key)
    return keys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("locales", nargs="?", type=Path, default=Path("src/locales"))
    args = parser.parse_args()
    if not args.locales.exists():
        print(f"No locale directory found at {args.locales}; add locale JSON files before release.", file=sys.stderr)
        return 2
    files = sorted(args.locales.glob("*.json"))
    if len(files) < 23:
        print(f"Only {len(files)} locale JSON files found; 23 locale files are required.", file=sys.stderr)
        return 1
    violations: list[str] = []
    for path in files:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            violations.append(f"{path}: invalid JSON: {error}")
            continue
        keys = flatten(payload)
        for key in CRITICAL_KEYS:
            if key not in keys:
                violations.append(f"{path}: missing critical glossary key '{key}'")
            elif not any(
                str(value).strip()
                for name, value in payload.items()
                if name == key
            ) and key not in {item.rsplit(".", 1)[-1] for item in keys}:
                violations.append(f"{path}: critical glossary key '{key}' is empty")
    if violations:
        print("\n".join(violations), file=sys.stderr)
        return 1
    print(f"Validated {len(files)} locale files and {len(CRITICAL_KEYS)} critical glossary keys.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
