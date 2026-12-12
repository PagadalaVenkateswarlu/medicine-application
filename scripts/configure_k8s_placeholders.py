#!/usr/bin/env python3

"""
Replaces all __REQUIRED_...__ placeholders in deploy/k8s/*.yaml with real GCP values
and runs scripts/check_release_policy.py --deployment-ready to verify readiness.
"""

import glob
import json
import os
import subprocess
import sys

REQUIRED_KEYS = [
    "__REQUIRED_PROJECT_ID__",
    "__REQUIRED_NAMESPACE__",
    "__REQUIRED_DOMAIN__",
    "__REQUIRED_CLOUD_SQL_INSTANCE__",
    "__REQUIRED_DATABASE_NAME__",
    "__REQUIRED_ARTIFACT_REPOSITORY__",
    "__REQUIRED_IMAGE_TAG__",
    "__REQUIRED_MEDICINE_IMAGE_BUCKET__",
    "__REQUIRED_VERIFIED_SENDER_EMAIL__",
    "__REQUIRED_CLOUD_ARMOR_POLICY__",
    "__REQUIRED_API_GSA_EMAIL__",
    "__REQUIRED_MIGRATION_GSA_EMAIL__",
    "__REQUIRED_RETENTION_GSA_EMAIL__",
    "__REQUIRED_DB_USER_SECRET__",
    "__REQUIRED_DB_PASSWORD_SECRET__",
    "__REQUIRED_MIGRATION_DB_USER_SECRET__",
    "__REQUIRED_MIGRATION_DB_PASSWORD_SECRET__",
    "__REQUIRED_RETENTION_DB_USER_SECRET__",
    "__REQUIRED_RETENTION_DB_PASSWORD_SECRET__",
    "__REQUIRED_PRESCRIPTION_ENCRYPTION_SECRET__",
    "__REQUIRED_SENDGRID_SECRET__",
    "__REQUIRED_REDIS_URL_SECRET__",
    "__REQUIRED_RAZORPAY_KEY_ID_SECRET__",
    "__REQUIRED_RAZORPAY_KEY_SECRET_SECRET__",
    "__REQUIRED_RAZORPAY_WEBHOOK_SECRET_SECRET__",
    "__REQUIRED_WHATSAPP_VERIFY_TOKEN_SECRET__",
    "__REQUIRED_WHATSAPP_APP_SECRET_SECRET__",
    "__REQUIRED_WHATSAPP_ACCESS_TOKEN_SECRET__",
    "__REQUIRED_WHATSAPP_PHONE_ID_SECRET__",
]


def main():
    values = {}

    if len(sys.argv) == 2 and os.path.isfile(sys.argv[1]):
        with open(sys.argv[1], "r", encoding="utf-8") as file:
            values = json.load(file)

        missing = [key for key in REQUIRED_KEYS if not str(values.get(key, "")).strip()]
        if missing:
            print("Aborted: missing values for:")
            for key in missing:
                print(f"- {key}")
            sys.exit(1)
    else:
        print("Enter your GCP production values (leave blank to abort):")
        for key in REQUIRED_KEYS:
            value = input(f"{key}: ").strip()
            if not value:
                print(f"Aborted: {key} cannot be empty.")
                sys.exit(1)
            values[key] = value

    replacement_values = dict(values)
    if "__REQUIRED_API_GSA_EMAIL__" in replacement_values:
        replacement_values["__REQUIRED_GSA_EMAIL__"] = replacement_values[
            "__REQUIRED_API_GSA_EMAIL__"
        ]

    yaml_files = sorted(glob.glob("deploy/k8s/*.yaml"))

    for filepath in yaml_files:
        with open(filepath, "r", encoding="utf-8") as file:
            content = file.read()

        for placeholder, real_value in replacement_values.items():
            content = content.replace(placeholder, str(real_value))

        with open(filepath, "w", encoding="utf-8") as file:
            file.write(content)

        print(f"Updated: {filepath}")

    print("\nRunning release policy verification gate...")
    result = subprocess.run(
        [sys.executable, "scripts/check_release_policy.py", "--deployment-ready"]
    )
    sys.exit(result.returncode)


if __name__ == "__main__":
    main()
