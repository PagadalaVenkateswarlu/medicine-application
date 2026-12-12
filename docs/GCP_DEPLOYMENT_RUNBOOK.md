# GCP Mumbai Production Cutover Runbook

Use this runbook only after the GCP project, VPC, Cloud SQL, Memorystore, Secret Manager,
Workload Identity, domains, certificates, and regional Artifact Registry have been provisioned.
Do not configure real customer data in a project until qualified privacy and pharmacy review is complete.

## 1. Create resources and secrets

1. Create the `asia-south1` GKE Autopilot cluster and private Cloud SQL instance.
2. Create the KMS key ring `medicine-dpdp-keyring` and key `pii-envelope-key`.
3. Create Memorystore Redis and the required Secret Manager secrets for database, SendGrid,
   Redis, Razorpay, WhatsApp, and prescription encryption credentials.
4. Grant the API Workload Identity service account only the required Secret Manager and KMS roles.

## 2. Replace Kubernetes placeholders

Review values locally, then use the JSON-driven helper:

```bash
python3 scripts/configure_k8s_placeholders.py --config /secure/path/gcp-placeholders.json
```

The JSON keys are existing `__REQUIRED_...__` placeholders. The helper replaces only
top-level production manifest files under `deploy/k8s/` and automatically runs:

```bash
python3 scripts/check_release_policy.py --deployment-ready
```

Interactive mode is available in a terminal:

```bash
python3 scripts/configure_k8s_placeholders.py
```

Secrets must remain in Secret Manager; never commit the JSON values or Kubernetes Secret data.

## 3. Apply database and application manifests

1. Apply namespace, ConfigMap, SecretProviderClass, and KMS/IAM prerequisite resources.
2. Run the migration Job and verify database grants and RLS.
3. Validate the generated resources:

```bash
kubectl kustomize deploy/k8s >/dev/null
python3 scripts/check_release_policy.py --deployment-ready
```

4. Apply the API Deployment, Service, Ingress, and backend security resources only after
   migration and staging checks pass.

## 4. Verify cutover

1. Verify `/health/live`, `/health/ready`, CORS, HTTPS, Secret Manager mounts, KMS decryption,
   Redis readiness, and provider webhook signatures.
2. Execute synthetic end-to-end checks; do not enable real pharmacy, payment, or customer data
   until Form 20/21 verification, clinical review, refund testing, backup/restore, CERT-In VAPT,
   and legal review are complete.
3. Confirm `VERIFIED_PUBLIC_STORE_IDS`, `ALLOW_SYNTHETIC_DATA=false`,
   `RETENTION_POLICY_APPROVED=false`, and all development/demo flags are disabled.
