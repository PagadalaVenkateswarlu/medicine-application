#!/usr/bin/env python3
"""Ingest verified clinical source JSON/Markdown into the citation corpus."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date
from pathlib import Path

import psycopg


ALLOWED_SECTIONS = {
    "indication",
    "contraindication",
    "renal_hepatic_dosing",
    "side_effects",
    "food_drug_interaction",
    "lab_monitoring_rule",
    "pregnancy_lactation",
}
ALLOWED_SOURCES = {"CDSCO", "Indian_Pharmacopoeia", "Manufacturer_PI"}


def validate_record(record: dict, index: int) -> None:
    required = (
        "salt_name",
        "section_type",
        "content_text",
        "source_name",
        "source_url",
        "source_verification_date",
        "verified_by_role",
    )
    missing = [key for key in required if not record.get(key)]
    if missing:
        raise ValueError(f"Record {index} missing required fields: {', '.join(missing)}")
    if record["section_type"] not in ALLOWED_SECTIONS:
        raise ValueError(f"Record {index} has unsupported section_type.")
    if record["source_name"] not in ALLOWED_SOURCES:
        raise ValueError(f"Record {index} has unsupported source_name.")
    date.fromisoformat(str(record["source_verification_date"]))
    if not isinstance(record.get("brand_examples", []), list):
        raise ValueError(f"Record {index} brand_examples must be a JSON array.")


def load_records(path: Path) -> list[dict]:
    if path.suffix.lower() == ".json":
        payload = json.loads(path.read_text(encoding="utf-8"))
        records = payload if isinstance(payload, list) else payload.get("records")
        if not isinstance(records, list):
            raise ValueError("JSON input must be a list or contain a 'records' array.")
        return records
    if path.suffix.lower() in {".md", ".markdown"}:
        text = path.read_text(encoding="utf-8")
        records = []
        for block in text.split("\n---\n"):
            lines = block.strip().splitlines()
            if not lines:
                continue
            fields: dict[str, str] = {}
            content_lines: list[str] = []
            in_content = False
            for line in lines:
                if line.startswith("content_text:"):
                    in_content = True
                    content_lines.append(line.split(":", 1)[1].strip())
                elif in_content:
                    content_lines.append(line)
                elif ":" in line:
                    key, value = line.split(":", 1)
                    fields[key.strip()] = value.strip()
            if content_lines:
                fields["content_text"] = "\n".join(content_lines).strip()
            if fields:
                records.append(fields)
        return records
    raise ValueError("Only .json, .md, and .markdown files are supported.")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path)
    parser.add_argument("--database-url", default=os.environ.get("DATABASE_URL"))
    parsed = parser.parse_args()
    if not parsed.database_url:
        print("DATABASE_URL is required.", file=sys.stderr)
        return 2
    try:
        records = load_records(parsed.path)
        for index, record in enumerate(records, start=1):
            validate_record(record, index)
        with psycopg.connect(parsed.database_url) as connection:
            with connection.cursor() as cursor:
                for record in records:
                    cursor.execute(
                        """
                        INSERT INTO clinical_knowledge_chunks (
                            salt_name, brand_examples, section_type, content_text,
                            source_name, source_url, source_verification_date,
                            verified_by_role
                        )
                        VALUES (
                            %(salt_name)s, %(brand_examples)s::jsonb, %(section_type)s,
                            %(content_text)s, %(source_name)s, %(source_url)s,
                            %(source_verification_date)s, %(verified_by_role)s
                        )
                        """,
                        {
                            **record,
                            "brand_examples": json.dumps(record.get("brand_examples", [])),
                        },
                    )
        print(f"Ingested {len(records)} verified clinical chunks.")
        return 0
    except (OSError, json.JSONDecodeError, ValueError, psycopg.Error) as error:
        print(f"Ingestion failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
