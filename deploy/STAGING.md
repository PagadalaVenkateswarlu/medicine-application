# GCP staging gate

The GKE and Cloud SQL templates are intentionally incomplete and use required
value placeholders. The base Kustomize set excludes the API Deployment and
Ingress; apply them separately only after the checks below pass. The API
manifest requests one replica. Follow the project, Identity Platform,
database-role, network, IAM, Secret Manager, and deployment sequence in the
root [README](../README.md); do not put real customer or medicine-linked
information into staging.

## Synthetic-only test setup

Use a dedicated non-production GCP project, Cloud SQL instance/database,
Kubernetes namespace, Identity Platform test tenant/users, encryption keys,
and notification configuration. Do not share production accounts, secrets,
database, backups, logs, or recipients. Create a test customer, store, staff
member, and platform-admin identity; allowlist only their Identity Platform
UIDs. Keep real people out of the allowlist.

The staging overlay in `deploy/k8s/staging` enables the synthetic prescription
and clinic-verification simulations, advanced-security controls, and required
owner/staff TOTP claims; it sets notifications to local-only and keeps
retention approval off.
The mutation limiter allows 60 mutating `/api/` or `/mcp/` requests per minute
per bearer-token fingerprint or client IP in each API process. It is not
shared across replicas and does not replace Cloud Armor. Replace the overlay's
`__REQUIRED_SYNTHETIC_TEST_USER_IDS__` value with comma-separated test UIDs
before rendering it; also resolve all deployment placeholders. Review the
rendered manifests and verify the image, project, database, namespace, secret
references, `APP_ENV=staging`, and flags before applying. The base excludes
the API Deployment and Ingress; those remain separate gated steps below.
Never use `VITE_DEMO_BUILD` or the local demo adapter for staging.

Prescription and clinic steps below exercise only synthetic records and
simulation outcomes. They do not verify a pharmacist, validate a license,
authorize a listing, or permit regulated dispensing. A mock "approve" action
must never be treated as a clinical or legal decision.

Before applying the API Deployment:

- Confirm Identity Platform email/password sign-in and email verification are
  enabled for store accounts, and a test owner can sign in using a verified
  email and password. Enable and enforce Identity Platform TOTP MFA for
  privileged accounts; test owner/staff enrollment, authenticator challenge,
  failure, and recovery with synthetic identities. Confirm the API rejects
  owner/staff tokens without a `totp` second-factor claim. Platform-admin test
  claims must be assigned only to a test identity with MFA enrolled; verify an
  admin token without its second factor is denied. Enable the phone provider
  with a test-only SMS policy, authorized reCAPTCHA domains, and synthetic
  test numbers before testing customer OTP. Identity Platform test phone
  numbers use fixed codes and do not send SMS; test actual delivery only with
  an approved test destination in this isolated project and account for SMS
  charges. Verify first-time sign-up requires a first and last name and
  returning customer sign-in does not ask for names. Verify country selection and
  E.164 normalization for intended destinations; the Identity Platform SMS
  region policy still controls which countries can receive messages.
- Apply the Alembic Job successfully using `medicine_migrator`, then grant the
  least-privilege table/sequence permissions to `app_runtime` and
  `app_retention`. Confirm the runtime role is not a table owner and has no
  `BYPASSRLS`.
- Apply migration `20261217_0027` and configure a dedicated synthetic-staging
  product-image bucket through `MEDICINE_IMAGE_BUCKET`. Use uniform
  bucket-level access, a bucket-scoped public object-viewer binding, and only
  object creator/deleter grants for the API Workload Identity. Use synthetic
  medicine packaging images with commercial-use rights; verify owner-only
  upload, file type/size checks, public catalog display, replacement, unlisting,
  and deletion. Never put customer or prescription images in this bucket.
- For cabinet photo/OCR staging tests, apply migration `20261216_0026`, verify
  the API identity can read only the mounted encryption keyring, and confirm
  Tesseract runs locally in the API container. Test photo consent, encrypted
  storage, owner-only retrieval, deletion on consent revocation, and manual
  confirmation of OCR text. Do not send images to an external OCR or AI
  provider. Keep order SMS and remote push notifications disabled; use only
  Identity Platform's synthetic test numbers for customer OTP.
- Confirm the database uses private connectivity through the Cloud SQL Auth
  Proxy and only the appropriate Workload Identity can access each Secret
  Manager credential.
- Test two-owner API isolation, consent gating, inventory concurrency,
  privacy export/erasure, audit logging, and the suspended retention job with
  disposable records.
- Apply the latest staff-permissions migration before starting the API. Verify
  that an owner can grant/revoke inventory and sales-entry sections, that staff
  cannot call a section's API after its grant is removed, and that customer,
  financial-history, privacy, and team endpoints remain owner-only.
- If exercising recall administration, apply migration `20261207_0024`, enable
  `FEATURE_MEDICINE_RECALL_ADMIN` only in synthetic staging, and verify
  non-admin accounts are denied, admin access requires MFA, and admin requests
  do not load store workspace data. Confirm audit events are recorded and the
  application role cannot update/delete audit rows. Treat every manually
  entered source as unverified. Confirm recall records do not affect cabinet
  safety results and that medicine sharing/listing remains unavailable.
- Migration `20261207_0025` adds a mock clinic-verification schema. Enable
  `FEATURE_CLINIC_VERIFICATION_MOCK` only in this synthetic staging overlay,
  with `ALLOW_SYNTHETIC_DATA=true` and the test UID allowlist. Verify non-
  allowlisted identities are denied and mock application decisions do not
  verify licenses, affect medicine safety, or enable public listing/sharing.
- Test prescription upload/review only with synthetic test records and
  allowlisted identities. Confirm uploads do not invoke external AI, mock
  decisions are labeled as simulations, and prescription-required order
  confirmation/completion remains blocked in production configuration.
- Test the `/shop` mobile OTP sign-in and phone-only customer activation flow.
  Confirm an unassigned phone token cannot use customer APIs until activated
  and cannot inherit store-owner access. Confirm anonymous users can see only
  explicitly listed inventory from enabled stores, while an order requires a
  verified customer, privacy
  acknowledgement, an available listing, and owner-only order access.
- Do not deploy this auth change against existing real customer accounts
  without a separately reviewed phone/account-history migration plan; this
  release does not migrate email-only customer identities.
- Confirm order requests remain visible in the owner dashboard and that the
  staging `ORDER_NOTIFICATION_MODE` is `local`; only test email delivery with
  a separately approved synthetic recipient. WhatsApp status updates remain
  disabled unless an approved Meta template, a business number, credentials
  from Secret Manager, and explicit customer opt-in are configured. Test only
  with allowlisted synthetic identities and numbers; do not treat an API
  acceptance response as proof of delivery.
- Confirm local development authentication is unavailable in staging:
  `APP_ENV` must not be `development`, and `DEV_AUTH_BYPASS` must be unset or
  false. Do not configure `VITE_DEV_AUTH_BYPASS`, `VITE_DEMO_BUILD`, or
  `VITE_LOCAL_DEMO_DATA` in a deployed client. The local demo adapter stores
  unencrypted synthetic state in browser storage and must never be used with
  staging or production data.
- For Capacitor builds, include the native WebView's `https://localhost` origin
  in backend `ALLOWED_ORIGINS`. Firebase's browser-based phone authentication
  does not support `localhost` as a hosted domain: test web OTP on an authorized
  HTTPS website, and do not claim native phone OTP works until a supported
  native flow is implemented and device-tested. On physical Android and iOS
  devices, test store email/password sign-in, session persistence, store email
  verification and reset via the configured public website, API failures, and
  location permission prompts. Confirm the app makes no API request to a
  placeholder or non-HTTPS origin.
- Test that customers first select current location, a Google Maps place/map
  point, or a city/locality, and only then enter the main customer page. Confirm
  map selections show the returned locality/pincode and reveal the full address;
  when Geocoding returns no pincode, confirm none is fabricated. Confirm they
  can search medicines and chat with a selected pharmacy from that page.
  Verify medicine suggestions contain only public listings from the selected
  area, typo corrections are explicit customer choices, ambiguous matches are
  not auto-corrected, and no suggestion implies a medicine substitute.
  Confirm customer search
  and orders require no PIN field, map place suggestions are restricted to
  India, and the city/locality fallback works without Maps or location
  permission. Verify current-location permission is requested only after the
  customer chooses that action, nearby results are distance-sorted and limited
  to 25 km, and customer coordinates are not written to database records.
  Verify public shop coordinates appear as map pins only for enabled
  storefronts, owners can save both coordinates or clear both, and
  half-filled/out-of-range coordinates are rejected.
- Confirm prescription-required requests cannot be confirmed, no order
  reserves inventory or takes payment, and the customer chat assistant uses
  only that store's public listings and profile. Verify it declines
  medical-advice requests and routes unsupported questions to the store inbox.
  With Vertex AI enabled, verify the AI opt-in is off by default, AI search
  requires a verified customer, exact local matches do not call the model,
  retrieved AI candidates are limited to the selected area's public listings,
  and model output can select only those candidate IDs. Confirm requested
  strengths and dosage forms are not changed, no synonyms or substitutions are
  returned, unrelated query text is omitted, and no model call occurs without a
  close catalog-name candidate. Store-support replies use fixed local rules;
  verify the raw chat message is never sent to Vertex AI. Verify known
  medical/symptom keyword queries are not sent to Vertex AI, and model errors
  are surfaced without a silent fallback. Check SendGrid notifications contain no
  customer/order details and verify the owner dashboard holds the request
  information.
- Verify retention stays suspended and exits before database access while
  `RETENTION_POLICY_APPROVED` is false. Do not enable it until counsel-approved
  retention periods, exceptions, and deletion/restore procedures are reviewed.
- Configure Cloud Monitoring uptime checks and alerts for the frontend and
  API, and monitor API errors/latency, pod readiness/restarts, and Cloud SQL
  availability/storage/connections. Send a test alert and verify the
  notification route reaches the on-call owner. Measure the checklist's
  availability and page-performance targets; do not claim they are met until
  the measurements support them.
- Confirm Cloud SQL automated backups and point-in-time recovery are configured
  for the isolated staging instance. Restore a backup into a separate test
  instance, verify the restored schema and synthetic workflows, and record the
  measured recovery point and recovery time. Validate incident-response and
  rollback procedures; a configured backup is not evidence of a successful
  restore.

After all checks pass and the schema migration/runtime grants are verified,
apply the API Deployment and wait for it to become ready before applying the
Ingress:

```powershell
kubectl apply -f deploy/k8s/40-api.yaml
kubectl rollout status deployment/api -n YOUR_NAMESPACE
kubectl apply -f deploy/k8s/50-ingress.yaml
```

Production prescription upload, pharmacist credential verification, payment capture,
delivery scheduling, free-form generative chat, medical chat responses, and
self-service account deletion are not enabled. Do not promise those
capabilities to customers or confirm prescription requests from this release.

The Cloud Build pipeline first checks the configured `asia-south1` region and
rejects enabled development-auth and local-demo settings, then performs local/unit
checks and pushes image tags, but
does not provision cloud infrastructure or prove live Identity Platform, database,
Workload Identity, network, restore, legal, or security behavior. Configure
Cloud Armor and a shared production rate-limit control, and complete qualified
Indian privacy, pharmacy, and accounting review before any real-data launch.
