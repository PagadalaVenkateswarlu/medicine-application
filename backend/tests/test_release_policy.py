import tempfile
import unittest
from pathlib import Path

from scripts.check_release_policy import (
    check_deployment_readiness,
    check_release_policy,
)


class ReleasePolicyTests(unittest.TestCase):
    def setUp(self):
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary_directory.name)
        self._write(
            "deploy/k8s/10-config.yaml",
            """apiVersion: v1
kind: ConfigMap
data:
  APP_ENV: production
  VERTEX_AI_LOCATION: asia-south1
""",
        )
        self._write("cloudbuild.yaml", self._registry_image())
        self._write(
            "deploy/k8s/30-frontend.yaml",
            self._registry_image(),
        )
        self._write(
            "deploy/k8s/35-schema-migration.yaml",
            self._registry_image() + self._cloud_sql_connection(),
        )
        self._write(
            "deploy/k8s/40-api.yaml",
            self._registry_image() + self._cloud_sql_connection(),
        )
        self._write(
            "deploy/k8s/45-retention-cronjob.yaml",
            self._registry_image() + self._cloud_sql_connection(),
        )
        self._write(
            "backend/migrations/versions/20261227_0037_community_feedback.py",
            'op.execute("FORCE ROW LEVEL SECURITY")\n',
        )
        self._write_release_migrations()

    def tearDown(self):
        self.temporary_directory.cleanup()

    def _write(self, relative_path, content):
        path = self.root / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        return path

    def _write_release_migrations(self):
        migrations = {
            "20261231_0042_storefront_checkout_preferences.py": """
revision = "20261231_0042"
op.execute("ALTER TABLE public.medicines FORCE ROW LEVEL SECURITY")
op.execute("ALTER TABLE public.online_orders FORCE ROW LEVEL SECURITY")
op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON public.medicines TO app_runtime")
op.execute("GRANT SELECT, INSERT, UPDATE ON public.online_orders TO app_runtime")
""",
            "20270101_0043_sales_gst_slab.py": """
revision = "20270101_0043"
op.execute("ALTER TABLE public.sales FORCE ROW LEVEL SECURITY")
op.execute("GRANT SELECT, INSERT ON public.sales TO app_runtime")
""",
            "20270102_0044_store_pos_master_catalog.py": """
revision = "20270102_0044"
op.execute("ALTER TABLE public.sales FORCE ROW LEVEL SECURITY")
op.execute("GRANT SELECT, INSERT ON public.sales TO app_runtime")
op.execute("GRANT SELECT, INSERT ON public.purchases TO app_runtime")
op.execute("GRANT SELECT, INSERT, UPDATE ON public.medicine_batches TO app_runtime")
""",
        }
        for filename, contents in migrations.items():
            self._write(f"backend/migrations/versions/{filename}", contents)

    @staticmethod
    def _registry_image(region="asia-south1"):
        return f"image: {region}-docker.pkg.dev/project/repository/image:tag\n"

    @staticmethod
    def _cloud_sql_connection(region="asia-south1"):
        return (
            "            - __REQUIRED_PROJECT_ID__:"
            f"{region}:__REQUIRED_CLOUD_SQL_INSTANCE__\n"
        )

    @staticmethod
    def _configured_cloud_sql_connection(region="asia-south1"):
        return f"            - project-id:{region}:instance-name\n"

    def _write_configured_deployment_manifests(self):
        self._write(
            "deploy/k8s/10-config.yaml",
            """apiVersion: v1
kind: ConfigMap
data:
  APP_ENV: production
  VERTEX_AI_LOCATION: asia-south1
  ALLOW_SYNTHETIC_DATA: "false"
  RETENTION_POLICY_APPROVED: "false"
  ALLOWED_ORIGINS: https://app.example.com,https://localhost
  VERIFIED_PUBLIC_STORE_IDS: ""
  PUBLIC_APP_URL: https://app.example.com
""",
        )
        for filename in (
            "00-namespace.yaml",
            "20-secret-manager.yaml",
            "21-migration-secrets.yaml",
            "22-retention-secrets.yaml",
            "49-backend-security.yaml",
            "50-ingress.yaml",
        ):
            self._write(f"deploy/k8s/{filename}", "kind: ConfigMap\n")
        self._write(
            "deploy/k8s/kustomization.yaml",
            "resources:\n  - 00-namespace.yaml\n",
        )
        for filename in (
            "35-schema-migration.yaml",
            "40-api.yaml",
            "45-retention-cronjob.yaml",
        ):
            self._write(
                f"deploy/k8s/{filename}",
                self._registry_image() + self._configured_cloud_sql_connection(),
            )

    def test_accepts_fully_configured_production_manifests(self):
        self._write_configured_deployment_manifests()

        self.assertEqual(check_deployment_readiness(self.root), [])

    def test_rejects_unresolved_deployment_placeholders(self):
        self._write_configured_deployment_manifests()
        config_path = self.root / "deploy/k8s/10-config.yaml"
        config_path.write_text(
            config_path.read_text(encoding="utf-8")
            + '  DATABASE_NAME: "__REQUIRED_DATABASE_NAME__"\n',
            encoding="utf-8",
        )

        errors = check_deployment_readiness(self.root)

        self.assertTrue(any("unresolved deployment placeholder" in error for error in errors))

    def test_rejects_api_or_ingress_in_base_kustomization(self):
        self._write_configured_deployment_manifests()
        self._write(
            "deploy/k8s/kustomization.yaml",
            "resources:\n  - 40-api.yaml\n  - 50-ingress.yaml\n",
        )

        errors = check_deployment_readiness(self.root)

        self.assertTrue(any("separately gated" in error for error in errors))

    def test_rejects_configured_cloud_sql_outside_expected_region(self):
        self._write_configured_deployment_manifests()
        self._write(
            "deploy/k8s/35-schema-migration.yaml",
            self._registry_image()
            + self._configured_cloud_sql_connection("us-central1"),
        )

        errors = check_deployment_readiness(self.root)

        self.assertTrue(any("Cloud SQL instances" in error for error in errors))

    def test_rejects_public_app_origin_not_allowed_by_api_cors(self):
        self._write_configured_deployment_manifests()
        config_path = self.root / "deploy/k8s/10-config.yaml"
        config_path.write_text(
            config_path.read_text(encoding="utf-8").replace(
                "https://app.example.com\n",
                "https://different.example.com\n",
            ),
            encoding="utf-8",
        )

        errors = check_deployment_readiness(self.root)

        self.assertTrue(any("PUBLIC_APP_URL" in error for error in errors))

    def test_accepts_approved_region_and_disabled_auth_bypass(self):
        self.assertEqual(
            check_release_policy(self.root, {"APP_ENV": "test"}),
            [],
        )

    def test_rejects_release_migration_without_forced_rls_or_runtime_grant(self):
        self._write(
            "backend/migrations/versions/20270103_0045_unsecured.py",
            'revision = "20270103_0045"\n',
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("force row-level security" in error for error in errors))
        self.assertTrue(any("grant required access to app_runtime" in error for error in errors))

    def test_totp_mfa_is_required_in_production_and_staging(self):
        repository_root = Path(__file__).resolve().parents[2]
        production_config = (
            repository_root / "deploy/k8s/10-config.yaml"
        ).read_text(encoding="utf-8")
        staging_overlay = (
            repository_root / "deploy/k8s/staging/kustomization.yaml"
        ).read_text(encoding="utf-8")

        self.assertIn('FEATURE_ADVANCED_SECURITY: "true"', production_config)
        self.assertIn('ADVANCED_SECURITY_REQUIRE_MFA: "true"', production_config)
        self.assertRegex(
            staging_overlay,
            r'(?m)^        path: /data/APP_ENV\n'
            r'        value: staging$',
        )
        self.assertRegex(
            staging_overlay,
            r'(?m)^        path: /data/FEATURE_ADVANCED_SECURITY\n'
            r'        value: "true"$',
        )
        self.assertRegex(
            staging_overlay,
            r'(?m)^        path: /data/ADVANCED_SECURITY_REQUIRE_MFA\n'
            r'        value: "true"$',
        )

    def test_rejects_non_india_vertex_ai_location(self):
        config_path = self.root / "deploy/k8s/10-config.yaml"
        config_path.write_text(
            config_path.read_text(encoding="utf-8").replace(
                "asia-south1", "us-central1"
            ),
            encoding="utf-8",
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("VERTEX_AI_LOCATION" in error for error in errors))

    def test_rejects_non_india_cloud_sql_region(self):
        path = self.root / "deploy/k8s/35-schema-migration.yaml"
        path.write_text(
            self._registry_image() + self._cloud_sql_connection("us-central1"),
            encoding="utf-8",
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("Cloud SQL instances" in error for error in errors))

    def test_rejects_enabled_auth_bypass_in_deployment_manifest(self):
        self._write(
            "deploy/k8s/10-config.yaml",
            """apiVersion: v1
kind: ConfigMap
data:
  APP_ENV: production
  VERTEX_AI_LOCATION: asia-south1
  DEV_AUTH_BYPASS: "true"
""",
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("DEV_AUTH_BYPASS" in error for error in errors))

    def test_rejects_enabled_demo_flags_in_deployment_manifest(self):
        for flag in (
            "VITE_DEMO_BUILD",
            "VITE_LOCAL_DEMO_DATA",
            "ALLOW_SYNTHETIC_DATA",
            "RETENTION_POLICY_APPROVED",
        ):
            with self.subTest(flag=flag):
                self._write(
                    "deploy/k8s/10-config.yaml",
                    f"""apiVersion: v1
kind: ConfigMap
data:
  APP_ENV: production
  VERTEX_AI_LOCATION: asia-south1
  {flag}: "true"
""",
                )

                errors = check_release_policy(self.root, {})

                self.assertTrue(any(flag in error for error in errors))

    def test_rejects_enabled_auth_bypass_in_ci_environment(self):
        for flag in (
            "DEV_AUTH_BYPASS",
            "VITE_DEV_AUTH_BYPASS",
            "VITE_DEMO_BUILD",
            "VITE_LOCAL_DEMO_DATA",
            "ALLOW_SYNTHETIC_DATA",
            "RETENTION_POLICY_APPROVED",
        ):
            with self.subTest(flag=flag):
                errors = check_release_policy(self.root, {flag: "TRUE"})
                self.assertTrue(any("CI environment" in error for error in errors))
        self.assertTrue(
            any(
                "synthetic staging user IDs" in error
                for error in check_release_policy(
                    self.root, {"SYNTHETIC_TEST_USER_IDS": "test-user"}
                )
            )
        )

    def test_rejects_enabled_frontend_auth_bypass_in_kubernetes_environment(self):
        self._write(
            "deploy/k8s/30-frontend.yaml",
            """apiVersion: apps/v1
kind: Deployment
spec:
  template:
    spec:
      containers:
        - name: frontend
          env:
            - name: VITE_DEV_AUTH_BYPASS
              value: "true"
          image: asia-south1-docker.pkg.dev/project/repository/image:tag
""",
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("VITE_DEV_AUTH_BYPASS" in error for error in errors))

    def test_rejects_non_india_artifact_registry(self):
        self._write(
            "deploy/k8s/30-frontend.yaml",
            self._registry_image("us-central1"),
        )

        errors = check_release_policy(self.root, {})

        self.assertTrue(any("Artifact Registry" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
