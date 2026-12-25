"""Repair mixed table ownership in a disposable local PostgreSQL database."""

from __future__ import annotations

import argparse
import os
import re
import sys

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


ROLE_PATTERN = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def quote_identifier(value: str) -> str:
    if not ROLE_PATTERN.fullmatch(value):
        raise SystemExit("Owner roles must contain only PostgreSQL-safe lowercase identifiers.")
    return '"' + value.replace('"', '""') + '"'


def validate_admin_url(url: str) -> None:
    parsed = make_url(url)
    hostname = (parsed.host or "").lower()
    database = parsed.database or ""
    if hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise SystemExit("The ownership repair is restricted to loopback PostgreSQL connections.")
    if database != "medicine":
        raise SystemExit("The ownership repair is restricted to the local medicine database.")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Move local development table ownership to one migration role."
    )
    parser.add_argument("--old-owner", default="medicine_dev")
    parser.add_argument("--new-owner", default="local_migrator")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()

    old_owner = quote_identifier(args.old_owner)
    new_owner = quote_identifier(args.new_owner)
    url = os.environ.get("DATABASE_ADMIN_URL")
    if not url:
        raise SystemExit("Set DATABASE_ADMIN_URL to a loopback PostgreSQL administrator connection.")
    validate_admin_url(url)

    engine = create_engine(url)
    with engine.connect() as connection:
        role = connection.scalar(text("SELECT current_user"))
        is_superuser = connection.scalar(text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user"))
        if not is_superuser:
            raise SystemExit(
                f"Role {role} cannot safely reassign ownership. "
                "Use a PostgreSQL superuser or run a database-administrator session."
            )

        owners = connection.execute(
            text(
                "SELECT tableowner, count(*) FROM pg_tables "
                "WHERE schemaname = 'public' GROUP BY tableowner ORDER BY tableowner"
            )
        ).all()
        print("Public table owners before repair:")
        for owner, count in owners:
            print(f"  {owner}: {count}")

        print(
            f"Would reassign objects owned by {args.old_owner} "
            f"and {args.new_owner} to {args.new_owner}."
        )
        if not args.apply:
            print("Dry run complete. Re-run with --apply to make the change.")
            return 0

        with engine.begin() as transaction:
            transaction.execute(
                text(
                    f"REASSIGN OWNED BY {old_owner}, {new_owner} TO {new_owner}"
                )
            )

        remaining = connection.execute(
            text(
                "SELECT tableowner, count(*) FROM pg_tables "
                "WHERE schemaname = 'public' GROUP BY tableowner ORDER BY tableowner"
            )
        ).all()
        print("Public table owners after repair:")
        for owner, count in remaining:
            print(f"  {owner}: {count}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
