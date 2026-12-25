# Venkateswara Medical Store

React/Vite frontend with Google Cloud Identity Platform and a FastAPI/PostgreSQL API. Identity Platform is the sole end-user authentication service; its compatible Firebase Web/Admin SDKs are client and server libraries, not a separate Firebase project or service. The deployment scaffold targets Google Cloud in Mumbai (`asia-south1`): GKE Autopilot, Cloud SQL for PostgreSQL, Artifact Registry, Secret Manager, and the Cloud SQL Auth Proxy.

**This is deployment scaffolding, not authorization to store real customer or medicine-linked data.** There is no provisioned GCP project, verified production Identity Platform configuration, live PostgreSQL migration, restore test, independent security test, or legal review in this workspace. Prescription content, cabinet photos, secure-order contact/address fields, store-customer chat bodies, registered push tokens, and lab booking request details use application-level encryption when Cloud KMS or a local development key is configured. Customer health-linked data can reveal sensitive information. Start with synthetic staging data only.

**Distributed abuse controls:** staging and production require `REDIS_URL` for
the sliding-window API limiter and daily Vertex/Indic AI call-token quotas.
Missing Redis configuration fails closed with `503` in staging/production;
development may use the local in-process resilience fallback. Configure
`AI_DAILY_CALL_QUOTA`, `AI_DAILY_TOKEN_QUOTA`,
`VOICE_DAILY_CALL_QUOTA`, and `VOICE_DAILY_TOKEN_QUOTA` before deployment.

**Synthetic P1 rules foundation:** `FEATURE_P1_SAFETY_RULES=true` enables an
authenticated `POST /api/synthetic/p1/evaluate` test endpoint only in development
or explicitly allowlisted staging. Its schedule, prescription, quantity, MRP,
dispatch, licence, batch, and H1 helpers are deterministic fixtures and do not
verify real medicines, people, pharmacies, prescribers, batches, or regulators.
The companion `POST /api/synthetic/p1/governance/evaluate` endpoint exercises
synthetic consent, guardian, step-up, OTP, audit-chain, erasure, grievance,
breach, notification-template, and payment-credential cases. These helpers do
not establish real compliance or audit tamper evidence.
P2 and P3 synthetic modules additionally cover exact-field substitution,
chronic-care, caregiver, cold-chain, urgent-review, supply, trust, ABHA,
partner-distribution, and model-governance boundaries. These remain previews;
they do not change real stock, consultations, records, dispensing, dispatch,
payments, or provider state.
The route and database order flows must not be described as dispensing clearance
or legal/clinical approval.

The India/Andhra Pradesh launch checklist is available at [`/compliance.html`](./public/compliance.html). It is informational, not legal advice or proof of licensing; each store and the platform operator must obtain qualified review and required approvals before launch.

Production public pharmacy listings fail closed. Add a store ID to the backend-only `VERIFIED_PUBLIC_STORE_IDS` allowlist only after an operator has independently checked that pharmacy's current premise licence and responsible pharmacist credentials with the relevant authorities. The app does not perform that verification, and this allowlist is not a substitute for a documented reviewer, evidence, expiry/recheck, suspension, and complaint process. Local and synthetic staging listings do not use this production gate.

## What is implemented

See the full implementation inventory in [`docs/FEATURE_REFERENCE.md`](./docs/FEATURE_REFERENCE.md).

## Usage

```bash
npm run dev          # Vite dev server on :5173 (proxies /api to :8001)
npm run test:demo    # frontend unit tests (node --test)
npm run lint         # oxlint
npm run check:i18n   # translation catalog coverage gate
npm run build        # production build with policy gate (scripts/build-production.mjs)
bash scripts/run-backend-tests.sh   # backend pytest suite
```

## Documentation index

| Document | Contents |
| --- | --- |
| [`docs/FEATURE_REFERENCE.md`](./docs/FEATURE_REFERENCE.md) | Full feature inventory, safety boundaries, and open work (full implementation reference). |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | System architecture and runtime boundaries. |
| [`PRODUCT_REQUIREMENTS.md`](./PRODUCT_REQUIREMENTS.md) | Product scope, personas, phased plan. |
| [`PROJECT_BRIEF.md`](./PROJECT_BRIEF.md) | Vision, build direction, open questions. |
| [`AI_ARCHITECTURE.md`](./AI_ARCHITECTURE.md) | AI modules, guardrails, rollout gates, runbooks. |
| [`COMPLIANCE_MATRIX.md`](./COMPLIANCE_MATRIX.md) | Regulatory/compliance mapping. |
| [`RULES_ENGINE.md`](./RULES_ENGINE.md) | Safety/business rules engine. |
| [`ERD.md`](./ERD.md) | Data model / entity relationships. |
| [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) | Tokens, components, visual conventions. |
| [`PHASE0_RELEASE_GATES.md`](./PHASE0_RELEASE_GATES.md) | Release gate checklist. |
| [`AUDIT.md`](./AUDIT.md) / [`THREAT_MODEL.md`](./THREAT_MODEL.md) | Security audit and threat model. |
| [`docs/GCP_DEPLOYMENT_RUNBOOK.md`](./docs/GCP_DEPLOYMENT_RUNBOOK.md) | GCP deployment runbook. |
| [`docs/PRODUCTION_SAFETY_OPERATIONS.md`](./docs/PRODUCTION_SAFETY_OPERATIONS.md) | Operational safety cutover. |
| [`docs/DAY0_LAUNCH_CHECKLIST.md`](./docs/DAY0_LAUNCH_CHECKLIST.md) | Day-0 launch checklist. |
| [`docs/CLINICAL_ESCALATION_SOP.md`](./docs/CLINICAL_ESCALATION_SOP.md) | Clinical escalation SOP. |
| [`docs/STORE_TRAINING_CARD.md`](./docs/STORE_TRAINING_CARD.md) | Store training card. |
| [`docs/MOBILE_AND_WEBVIEW.md`](./docs/MOBILE_AND_WEBVIEW.md) | Mobile and WebView notes. |
| [`docs/PAN_INDIA_DEPLOYMENT.md`](./docs/PAN_INDIA_DEPLOYMENT.md) | Pan-India deployment notes. |
| [`docs/STAGING.md`](./deploy/STAGING.md) | Staging overlay guide. |
| [`CHANGELOG.md`](./CHANGELOG.md) | Release notes and pre-release checks. |

- Cloud KMS envelope encryption is implemented through `backend/app/core/kms_crypto.py` for secure-order customer contact/address fields and store-customer chat message bodies. It uses the `asia-south1` `medicine-dpdp-keyring/pii-envelope-key` key when configured and preserves legacy plaintext chat rows on read. Full field-level rollout remains separate open work.
- Distributed Redis sliding-window rate limiting is implemented in `backend/app/middleware/rate_limiter.py` for GKE replicas. Production Redis configuration is required in Kubernetes/Secret Manager; a process-local fallback is only resilience for non-production or Redis-outage behavior.
- Razorpay Route split-payment order creation and signed webhook capture are implemented in `backend/app/api/payments.py`. Creation is tenant/identity checked and rejects `PENDING_CHECK` or `FLAGGED_PHARMACIST_REVIEW` orders; live merchant onboarding, settlement/refund operations, and reconciliation remain external gates.
- Deterministic CDSCO batch recall, renal-dosing, and drug-interaction guardrails are implemented in `backend/app/jobs/cdsco_sync.py` under Alembic migration `20261212_0026`. The seed SQL is synthetic/staging data, not a live CDSCO feed or dispensing approval.
- WhatsApp Business Cloud API webhook and interactive adherence support are implemented in `backend/app/api/whatsapp_webhook.py`, including signature verification and fixed emergency escalation responses. It requires provisioned Meta credentials and a licensed operational follow-up process.
- The customer `/health-hub` route includes an offline-cached Emergency SOS Medical Card and a caregiver panel in `src/components/CaregiverAndSosPanel.jsx`. The panel calls the authenticated, RLS-scoped `/api/caregiver/dashboard` endpoint outside demo builds; patient-initiated invitations are required before caregiver acceptance activates a link. It reports a seven-day rate of scheduled reminders marked taken when that feature is enabled. The current schema cannot safely derive location, days of stock, or refill prices, so those values are returned as unavailable rather than fabricated. Refill search can be prefilled from an active consented cabinet link, but it does not create an order or collect payment. Offline fallback profiles are explicitly synthetic. In local demo builds, a browser-local synthetic invitation → acceptance → separately scoped sharing → in-app alert simulation → revocation flow is available. The acceptance step does not verify a second real identity, and simulated alerts are never sent externally.
- Persistent high-contrast and 80–200% text-size settings are implemented through `src/context/AccessibilityContext.jsx` and pre-hydration restoration in `index.html`.
- GCP Kubernetes placeholder configuration is prepared by `scripts/configure_k8s_placeholders.py` using `gcp-prod-values.example.json`. Production values must never be committed; `gcp-prod-values.json` is ignored.
- Operational cutover documents are available in `docs/PRODUCTION_SAFETY_OPERATIONS.md`, `docs/PAN_INDIA_DEPLOYMENT.md`, `docs/MOBILE_AND_WEBVIEW.md`, `docs/GCP_DEPLOYMENT_RUNBOOK.md`, `docs/CLINICAL_ESCALATION_SOP.md`, `docs/STORE_TRAINING_CARD.md`, and `docs/DAY0_LAUNCH_CHECKLIST.md`.
- Market-parity API scaffolds are registered in `backend/app/main.py` and use forward-only migrations `20261220_0030` and `20261221_0031` in the active `backend/migrations/versions/` Alembic chain. They preserve `app_runtime` RLS and use explicit consent and provider configuration:
  - `POST /api/vision/scan` supports `VISION_SCANNER_MODE=synthetic_vlm` in development, `local_ocr`, and a disabled future `vertex_gemini` adapter. The deterministic VLM fixture returns structured empty extraction fields; it does not inspect the uploaded image. Local OCR checks recognized batch numbers against the app's local CDSCO recall registry. The red UI alert clearly distinguishes a match from an unreadable/unmatched batch; neither is a clearance to use or dispense. Images are not stored or sent to an AI provider. The camera/file scanner is available in `/health-hub` and `/shop`, with browser speech-synthesis safety notices in selected Indian languages.
  - `GET /api/catalog/generic-alternatives` lists only exact generic, strength, and dosage-form matches from public stores. This is not a bioequivalence determination or substitution recommendation. Optional Jan Aushadhi rows come only from an operator-configured `JAN_AUSADHI_PRICE_INDEX_FILE`; no live authoritative price feed is connected.
  - Teleconsult session and e-Rx preview endpoints are synthetic-only. They never book a doctor or issue a valid prescription.
  - `POST /api/orders/split` creates customer order requests for multiple selected public stores in one database transaction and groups them with a shared order ID. When `ENABLE_ATOMIC_STOCK_RESERVATION=true`, it locks matching inventory rows and atomically reserves unreserved stock; a shortage rolls the entire request back. Reservations are released when the store declines an order and reconciled on the synthetic-only completed transition. It does not collect payment or book delivery.
  - `GET /api/store/analytics/demand-forecast` is owner-only and combines recorded sales and confirmed/completed order quantities. Products without recorded demand are omitted; insufficient history is never imputed with synthetic demand. Suggestions are estimates, not purchase orders. The Owner Workspace Overview shows a Stockout & Refill Forecast card.
  - The owner command-center navigation uses `/command-center?tab=pos|orders|inventory|compliance|analytics`. It shows recorded POS totals, order-review states, and a seven-day sales/expiry view; the zero-batch setup card routes owners to store identifiers, profile coordinates, and inventory entry. Batch setup uses the current medicine batch fields; it does not create multiple batch rows.
  - `GET /api/store/analytics/inventory-velocity` is owner-only. It classifies available SKUs using recorded POS sales and estimates dead-stock cost only where a latest purchase rate exists. The cost is not batch-level valuation or accounting advice. Smart distributor PO CSVs are owner-review drafts, never sent to suppliers. `POST /api/store/compliance/supplier-invoice-ocr` accepts bounded image uploads and uses local Tesseract only; images and extracted text are not persisted, and every extracted field requires manual confirmation.
  - POS sales may store an optional owner-entered 5%/12%/18% GST slab snapshot (migration `20270101_0043`). Existing sales remain unclassified. Compliance CSVs group only recorded slabs and leave taxable value and CGST/SGST blank because the app does not record the tax price basis or tax components; these drafts are not statutory GSTR-1 returns. Store receipt licence/GSTIN and optional UPI VPA are self-reported owner settings. The 80mm print view includes batch/expiry when available and can encode a direct UPI payment instruction, but it does not collect, verify, or reconcile payments and is not a GST tax invoice.
  - Migration `20270102_0044` adds atomic `POST /api/store/pos/checkout`: FEFO locks owner batches, sells strip or tablet quantities from non-recalled stock expiring more than 30 days out, blocks Schedule X, and requires prescriber name/registration for Schedule H/H1. Sale tax components are split from GST-inclusive batch MRP using the recorded slab; confirm place of supply and tax treatment professionally. This endpoint records stock/sales only; it does not collect payment or create a statutory tax invoice.
  - Owner APIs include `GET /api/store/analytics/capital-lock`, `GET /api/store/procurement/smart-po`, and `GET /api/store/compliance/gst-summary`. Velocity uses batch-linked POS sales only; no observed sales are labeled unclassified, not dead stock. Procurement suggestions are review-only and never contact suppliers. GST output is a monthly management summary; legacy sales without stored components remain incomplete and it is not a GSTR-1 filing.
  - `POST /api/store/purchases/scan-invoice` uses local Tesseract to return clearly labeled structured batch candidates without persisting the image or OCR text. It is not a cloud Vision integration and ambiguous lines are not inferred. Owners must correct and confirm every batch through `POST /api/store/purchases/import-batches` before stock or purchase records are written.
  - `GET /api/system/readiness` is restricted to platform administrators with verified MFA and checks `app_runtime` RLS/policies, Redis, Cloud KMS, and configured `VERIFIED_PUBLIC_STORE_IDS`; it returns health status without exposing store IDs. `scripts/import_master_catalog.py` accepts a reviewed CSV with `canonical_name,generic_salt,strength,hsn_code,gst_slab,schedule_type`; use `--dry-run` first, then a privileged `CATALOG_IMPORT_DATABASE_URL` supplied outside source control. The import connection must own both catalogue tables or be a database superuser; never use `app_runtime`. Imports are idempotent; Schedule X records go to a table inaccessible to `app_runtime` and remain inactive in the runtime catalogue so POS fails closed. No master dataset is bundled, and imported tax/schedule classifications require qualified source review. The catalogue is not a verified clinical RAG source.
  - `POST /api/orders/{order_id}/shipments` creates a synthetic delivery preview only for a store-confirmed order and a test identity. Its destination is generated from pickup coordinates and the order ID; the endpoint does not accept or persist a customer's location. `GET /api/shipments/{shipment_id}/telemetry` returns deterministic interpolated GPS and an ETA; 4.2°C is a fixture for cold-chain shipments, not sensor data. `telemetry_json` is reserved for a future verified provider adapter; Shadowfax, Porter, and Shiprocket are not connected. The isolated local demo also lets a pharmacy start and advance a mock delivery linked to a confirmed synthetic order; customers see its timeline in their request details. It contacts no courier and collects no location or payment.
  - `POST /api/store/erp/sync-inventory` is owner-scoped, idempotent, and audit-logged, and can update stock/prices for existing medicine IDs. It is an authenticated inventory import endpoint, not a connected POS/ERP vendor integration.
  - `/api/abdm/consents` and `/api/labs/bookings` have provider adapter contracts configured through `MARKET_PARITY_ABDM_MODE`, `ABDM_PROVIDER_URL`, `ABDM_PROVIDER_TOKEN_FILE`, and the corresponding `MARKET_PARITY_LAB_MODE`, `LAB_PROVIDER_URL`, and `LAB_PROVIDER_TOKEN_FILE`. Test/development modes are deterministic; live gateway/provider protocols, commercial agreements, and compliance reviews are not verified. `/api/labs/parse-report` supports `LAB_PARSER_MODE=synthetic_biomarker` fixtures or local text extraction from PDFs. Structured values are encrypted via `field_encryptor` in RLS-scoped `patient_biomarkers`; no clinical interpretation is returned. Checkout guardrails load the latest stored eGFR only when the request does not supply one. Local transcription is unverified and not a diagnosis or dosing instruction; the future Vertex Gemini mode is disabled.
  - The Clinic Pad QR route is a short-lived synthetic code; it carries no patient data and is not an e-prescription. `/api/privacy/self-erase` defaults to `ERASURE_EXECUTION_MODE=dry_run`: it returns counts for order contact and shipment-identity anonymization plus scoped chat, caregiver, cabinet, biomarker, and push-device records, and appends a SHA-256 hash-chained receipt to `privacy_request_log` without deleting data. `enforce` requires `APP_ENV=staging` or `production` and `RETENTION_POLICY_APPROVED=true`; it anonymizes order/shipment customer references and order contact fields, deletes the listed records in one database transaction, then disables the Identity Platform account. Identity Platform disablement is a separate external operation and is retriable if it fails after the database transaction. Legal retention review remains required before enabling enforcement.
  - FCM device registration is opt-in, stores encrypted tokens, and sends only generic notifications. Native APNs/FCM credentials, Firebase project setup, Apple push configuration, device testing, and operational delivery monitoring remain external work.
- The advanced safety adapters are registered in `backend/app/main.py` and use migration `20261222_0032`. `POST /api/ai/voice-assistant` performs emergency-first multilingual phrase detection, emits 112/108 guidance, and uses fixed refill/timing/handoff intents; synthetic mode stores no transcript/audio. `GET /api/health/longitudinal-summary` decrypts only the authenticated customer's biomarker timeline and returns reminder counts, cabinet entries, and a non-diagnostic five-point clinician brief; production never fills an empty timeline with synthetic trends. Local development and explicitly allowlisted synthetic staging may show a labeled fixture. `GET /api/admin/pharmacovigilance/signals` is MFA-gated, groups PII-free adverse-event metadata only when at least two reports share a salt or batch, and stores a minimized draft report. `POST /api/pharmacist/copilot-assist` uses deterministic LASA pairs and requires a verified store in production; it does not approve or substitute a medicine. Owner-only `/api/store/analytics/outbreak-signals` uses broad daily topic/region counts, suppresses small counts, and labels estimates as search interest rather than an outbreak or purchase order. Run `python scripts/run_ai_redteam_suite.py` for the deterministic emergency, injection, Schedule X, interaction, renal, and LASA regression checks; Cloud Build runs it before image builds. No Vertex, Bhashini, Sarvam, or live PvPI/CDSCO provider is connected.
- Six specialized, deterministic modules are registered in `backend/app/main.py` and use forward-only migration `20261223_0033`:
  - `POST /api/insurance/precheck-claim` uses `INSURANCE_ADAPTER_MODE=synthetic_policy`, customer RLS, and Cloud KMS-encrypted policy/request/response records. Formulary and price fixtures generate estimates only; the packet does not submit a claim, issue an e-prescription, or guarantee GST/TPA eligibility. Final approval rests with the insurer/TPA.
  - `POST /api/health/optimize-dose-schedule` and the Health Hub `DoseTimelineCard` produce candidate meal windows from cabinet names and fixed spacing rules. Cabinet data has no verified dose/frequency, so unknown timing stays for pharmacist confirmation; the preview never changes a dose and must be checked with a doctor/pharmacist.
  - `POST /api/vision/verify-strip-authenticity` uses `ANTI_COUNTERFEIT_MODE=synthetic_vision` to check GTIN check-digit format and the local CDSCO batch registry. A format match does not establish pack authenticity; no image-recognition or authorized GS1 verification provider is connected, and authorized distributor sourcing remains essential.
  - `POST /api/health/log-device-reading` and `GET /api/health/vitals-history` support manual measurements and deterministic `DEVICE_OCR_MODE=synthetic_vitals` samples. Readings are encrypted with `field_encryptor`, patient-RLS scoped, and included in the longitudinal summary. Configured critical thresholds return a fixed 112/108 warning; this is not a continuous monitor or clinical interpretation.
  - Owner-only `/api/store/compliance/h1-register` and `/api/store/compliance/near-expiry-actions` are RLS-scoped to the owner's store. H1 output includes only explicitly H1-tagged order items and flags missing dispensing, prescriber, or batch fields; it is not a statutory register until those source records are completed and pharmacist-verified. Current inventory expiry is SKU-level rather than batch-level, and results say so.
  - `/api/caregiver/dashboard` adds a single prioritized weekly digest for repeated evening reminder-log gaps or a greater-than-15-point week-over-week drop. The caregiver check-in action stores a timestamp on the active consented link but does not notify a clinician; reminder logs do not prove a dose was missed or taken.
  - Synthetic policy/vision/vitals adapters are available only in development or allowlisted synthetic staging identities. Live insurer/TPA, authorized GS1/counterfeit verification, and device OCR providers are not connected. These features provide no autonomous medical advice.
- A deterministic AI platform layer adds authenticated MCP-compatible tools (`/api/mcp/tools/manifest` and `/api/mcp/tools/call`), a consent-gated four-stage customer care orchestrator (`/api/agents/coordinate`), cited source retrieval (`/api/ai/cited-guidance`), and the Owner/Admin FDE onboarding copilot (`/api/fde/normalize-catalog`, `/api/fde/store-readiness/{store_id}`). These adapters do not invoke Vertex or require model keys. Customer care reads require active `ai_chat` consent; MCP nearby stock fails closed without `VERIFIED_PUBLIC_STORE_IDS`; calls are rate-limited and audited with minimized metadata. Graph-RAG abstains unless an exact matching chunk from a verified Indian Pharmacopoeia/package-insert source exists with a recorded verification date. No reviewed clinical source corpus or production-verified clinician prescription source is supplied, so guidance abstains and clinic-cart preparation remains blocked. Schedule X, unknown-schedule, unknown/expired, and less-than-180-day catalog rows are quarantined. Catalog normalization is a preview only; fuzzy suggestions use existing store catalog entries and are not applied or treated as verified salt equivalence. Form 20/21 and cold-chain readiness fields are self-entered metadata, not independent verification or go-live approval. Forward-only migrations `20261224_0034`, `20261225_0035`, and `20261226_0036` extend minimized audit attribution, add narrowly scoped MFA platform-admin read access under RLS, and require explicit source-verification dates for citations. See [`AI_ARCHITECTURE.md`](./AI_ARCHITECTURE.md) for mode, data, and safety limits.
- The customer `/health-hub` workbench includes visible Care coordination, Cited guidance, and MCP tools tabs with explicit persisted `ai_chat` consent, safe abstention, emergency/Schedule X notices, and a consent revocation control. Local demo actions are labeled synthetic and make no provider or live-health-data calls. Owner Analytics exposes both FDE catalog/readiness workflows and the MCP store-readiness audit; the platform-admin workspace includes MFA-gated readiness and normalization workflows.
- The customer `/health-hub` exposes the advanced health cards plus a tabbed marketplace workbench for exact-field public generic comparisons, synthetic teleconsult/e-Rx status, ABDM consent requests, lab booking and PDF biomarker transcription, multi-store order requests, delivery quotes, and DPDP erasure. In isolated demo mode these actions use deterministic fixtures only; the live forms call authenticated APIs and show consent, owner/customer, and irreversible-action boundaries. The customer workbench does not collect payment credentials or imply that an e-Rx, booking, shipment, or account erasure is successful until the server responds.
- Owner **Analytics** includes POS/ERP inventory sync, pharmacist LASA clarification, simulated shipment/telemetry, outbreak estimates, and compliance audit panels. Inventory sync and shipment creation require explicit confirmation because they can write server records; simulated telemetry is not live rider or sensor data. Platform-admin **Recall registry** includes the PII-free PvPI draft-signal view; production requests remain subject to the backend platform-admin MFA check. Isolated demo actions never call these APIs or mutate backend records.
- Identity Platform email/password sign-up and sign-in, email verification, and password recovery for store and platform-admin accounts. Customer sign-in uses mobile OTP only; first-time verified phone users must provide first and last names before the API stores the display name in Identity Platform and assigns the customer role server-side. Returning customers sign in with phone and OTP only. The API verifies revoked sessions and requires verified phone OTP for customer access or verified email/password for store and platform-admin access. Production owner/staff access also requires a TOTP claim; platform administrators require an MFA second-factor claim.
- A feature-flagged private medicine cabinet supports manual medicine, strength, expiry-month, quantity, pack, storage, batch, and label-flag entry. After separate photo consent and encryption-key configuration, pack photos can be stored encrypted in PostgreSQL; revoking photo consent deletes them. Optional OCR uses local Tesseract on the API host and returns untrusted text for manual entry; it does not identify medicines or assess safety. The API returns a fail-closed safety assessment with configurable expiry thresholds and 30/7-day in-app expiry alerts when the cabinet is opened. These are not background notifications: SMS is unavailable; the new opt-in FCM hook is generic-only and remains unconfigured until native/provider setup and testing are complete. Local development suppresses order-email delivery by default; store requests remain visible in the dashboard. This is not a sharing/listing feature. Separate feature-gated admin panels manage manually entered recall records and a **synthetic-only mock clinic/pharmacy application workflow** in development or allowlisted staging, both with application audit events. Recall records are not checked against an authoritative live source and do not clear cabinet safety checks. The verification form sends only license metadata and selected-file MIME type/size; it does not upload file bytes or verify licensing. Mock decisions do not enable public listings or sharing. Country legal review, real license verification, background notifications, and SMS are not integrated.
- React data access through the authenticated FastAPI API; the browser no longer connects directly to the database.
- PostgreSQL models for stores, medicines, customers, sales, purchases, privacy requests, staff invitations, public order requests, store/customer availability messages, the isolated recall registry/audit log, and development mock clinic-verification applications/audit events.
- A customer catalog at `/shop` with location-first search using current location, Google Maps/Places selection, or a city/locality. Verified customer sign-in by mobile OTP is required before choosing a search area; after location selection, the pharmacy directory opens with name/area filtering, sorting, store details, and reported listing information. Customers can return to medicine search and browse categories drawn only from public listings in that selected area. Medicine search includes a separate comparison view that groups only exact public listing details (including name, strength, and dosage form) from participating pharmacies in that same selected area. It displays store-reported prices and availability, not third-party competitor prices; package sizes may differ and must be confirmed with the pharmacy. It does not show price history or alerts because the app has no verified historical listing feed. Similar names, AI-assisted matches, and alternatives are never grouped as the same product. Category results filter on the store-entered inventory category and do not infer medicine equivalence. Verified phone OTP is also required to send an order or sourcing request. Each store manages its own public profile. Customers do not enter a PIN code. Nearby search is one-time and limited to 25 km; public pharmacy coordinates are shown as map pins when owners enable their storefront and save coordinates. Raw customer coordinates are used only for the search request and are not saved to their account or database. Medicine-name suggestions are limited to public listings in the selected area, highlight the typed name, and offer a high-confidence, unambiguous spelling match for the customer to select, not silently substitute. Customers should confirm the exact product and strength with the pharmacy. Standard medicine search does not call AI; the separate catalog assistant remains behind its own explicit customer opt-in. Store-support replies are fixed server templates, not model-generated medical advice.
- Customer search supports keyboard-accessible suggestions from listed products and optional browser speech recognition when the browser supports it and microphone permission is granted. Speech is transcribed in the browser into the search field; it is not an external speech API.
- With customer opt-in, the pharmacy search UI displays up to three AI-assisted matches from public catalog listings and explicitly identifies local demo results as deterministic simulations. Production matching uses the configured catalog matcher; it only identifies names in the catalog and never recommends treatment, products as substitutes, or medicine use. Provider errors remain visible, and exact public listings remain available without opting in.
- Localization is in progress: the interface offers 23 Indian language choices, and the selected language persists between the React app and the standalone compliance page. Shared action, inventory/form, search/filter, phone, and customer pharmacy-discovery labels have draft translations; substantial workspace, customer, provider, and admin copy still falls back to English. The location-privacy notice remains in English pending qualified review. Translation catalogs are draft-only and require fluent review; safety, privacy, consent, and legal copy additionally require qualified domain review. Do not treat localization as complete or rely on translated safety-critical wording until those reviews and full-page coverage are complete. Medicine names and store-entered data remain as entered.
- Pharmacy listings show the public store address, region and PIN (when configured), contact phone/email (when supplied), a Google Maps search link, and available medicine details. Stores must keep these details current; the marketplace does not independently verify them.
- Medicine catalog searches use POST request bodies instead of URL query strings to avoid placing medicine terms and location data in browser history and routine URL access logs. Customer and owner pages use responsive layouts; production security headers allow the opt-in geolocation, screenshot-capture, and Google Maps flows.
- When a medicine has no available local match, customers can search the wider web and send a sourcing request with a captured/uploaded screenshot, quantity, and full delivery details to a selected pharmacy in their region. The selected store's owner inbox checks for new requests every 15 seconds; order-alert email goes to the store's configured notification email or contact email when SendGrid is configured. The pharmacy reviews the request, prepares a manually priced bill with payment instructions, and the customer can download it from their account. The existing customer request flow is not a live checkout; Razorpay integration is an explicitly gated module requiring external merchant configuration and pharmacist approval.
- Store owners can search the web for an official manufacturer package insert, enter a plain-language summary of its uses, precautions, and possible side effects, and attest that a responsible pharmacist reviewed it. The source URL and review date accompany the summary in the store inventory and public medicine listings. The “How to use” section directs customers to the exact leaflet and a pharmacist/clinician rather than giving dosage or treatment instructions. This is manual entry, not automated web scraping or AI-generated medical content. The app does not verify pharmacist credentials, source authenticity, or clinical accuracy. Synthetic demo medicines intentionally have no medical summaries.
- Tenant ownership predicates in API queries and PostgreSQL row-level security (RLS). Runtime connections must use the non-owner `app_runtime` role; the dedicated `app_retention` role is restricted to the scheduled retention job.
- Transactional inventory changes, customer consent attestation and notice version, verified-request attestation for customer export/erasure, data exports, contact anonymization, audit history, and a suspended-by-default retention CronJob.
- Owner-controlled, expiring staff invitations with server-verified Identity Platform custom claims and database-backed section grants. Owners can grant inventory access (Overview, Inventory, and Out of stock) and/or current non-prescription sales entry. The API enforces these grants; sales-only staff receive only currently sellable stock. Customer details, transaction history, bills, purchases, reports, privacy tools, and team management remain owner-only.
- Owners can upload photos of exact medicine packs for publicly listed products. The API validates and converts JPEG/PNG/WebP uploads to WebP, limits input to 5 MB, and stores them in a dedicated Google Cloud Storage bucket. These product images are public marketplace content, not proof of stock or product equivalence; only upload assets with commercial-use rights and no patient/customer details.
- Non-root Docker images, HTTPS GKE Ingress scaffold, Workload Identity service accounts, Secret Manager CSI mounts, one-off migration Job, and Cloud Build image pipeline. Cloud Build checks deployment region and rejects enabled development-auth bypass settings before backend tests and image builds.
- Capacitor Android and iOS project scaffolding that packages the shared React/Vite app, including the customer storefront and owner/staff workspaces with role-based access. The mobile build requires HTTPS API and website origins; native-device authentication, location permission prompts, signing, store disclosures, and app review still need physical-device testing and account-specific setup.
- The customer storefront footer has an illustrative mobile-app preview and disabled app-store/social placeholders. Its newsletter form is demo-only: it does not transmit or persist the entered address. Configure verified links and a consented mailing-list provider before enabling these integrations.
- The shared React footer shows disabled App Store, Google Play, and social buttons until a released app listing and official profile URLs are configured. These controls are not links; the app-download QR code is not configured.
- The customer Quick Order page uses locally bundled, captioned real photos in its four route cards. Pharmacy categories and diagnostic departments use the existing original category illustrations, with larger responsive cards. The photo credits page lists sources and licenses; photos are examples, not participating providers or service claims.
- The local mock owner workspace includes a **Readiness lab** for recording synthetic test marks across licensing, privacy/legal review, payment scenarios, web/API staging, and mobile releases. Marks are saved only in the browser's local demo state; they are not evidence of licence verification, legal compliance, payment, deployment, or app-store approval. Use the existing mock licensing queue and payment simulator only with synthetic values. The lab does not configure or deploy production infrastructure.
- The local Pharmacy OS and customer-services workspaces include a **Full marketplace demo** and **Marketplace safety tests** page. The full demo links synthetic catalog search, cart/request checks, Rx/OCR review states, fulfilment/payment simulation, care/reminder flows, consultation/lab requests, support, consent, audit, and provider previews. The safety runner exercises missing/expired prescriptions, excess quantity, prohibited schedules, and pharmacist-review routing. These are local UI fixtures: they do not call the order API, assess real medicines, validate providers, verify a prescription, collect money, or authorize dispensing. Keep all provider records synthetic until the relevant licensed sources, providers, and qualified reviews are approved.
- The same local workspace includes an **AI module lab** with fixture workflows for M1-M16, intended-purpose statements, prompt previews, purpose-specific mock consent, per-module simulated kill switches, emergency/injection/PII guardrail tests, deterministic answer validation, seeded evaluation cases, and a redacted session audit preview. This lab makes no model, clinical database, ABHA, pharmacy-tool, voice, or external-channel calls. It does not interpret real reports, triage real symptoms, approve prescriptions, or provide clinical guidance. The validator and audit log are local simulations, not an independent validator model or tamper-proof production audit system. See [`AI_ARCHITECTURE.md`](./AI_ARCHITECTURE.md) for module specs, prompt/guardrail policy, rollout gates, and runbooks.
- The local customer Health Hub includes a separate **Medicine share & expiry tracker**; the mock store-owner workspace includes its operations lab. Both use browser-local synthetic data only and do not alter the existing medicine cabinet, pharmacy orders, or inventory. The minimum shelf-life policy defaults to unset and household OTC sharing defaults off; this blocks listing until an owner selects a clearly marked test-only scenario. Prescription items cannot be publicly listed and can only exercise a matching mock clinic/licence/prescription case. Anonymous requests have an owner and 24-hour test deadline, handovers require donor and recipient confirmations, repeated synthetic CSV imports are idempotent, and caregiver/alert messages are recorded but never sent. Photos stay in local browser storage only after separate consent; withdrawing tracker consent clears its local records. The disposal directory contains no real addresses and falls back to asking a municipal body or pharmacist. This is not a verified medicine bank, recall feed, OCR service, legal policy, safe-disposal locator, offline-sync system, or production-ready sharing service; obtain qualified pharmacy, privacy, and legal review before any real-world use.
- The tracker’s visible Health Hub overview includes configurable 90/30/0-day local alert prompts, persistent weekly/seasonal review marks, synthetic starter drafts, reviewed-source workflow answers, guided anonymous request fixtures, and mock human-review appeals. Recipient suggestions are shown only after the deterministic eligibility checks pass. The “label reader” control only previews synthetic fields; it does not read photos, scan barcodes, or demonstrate OCR accuracy. Export downloads synthetic browser-local records; it is not a backend data-export/deletion service. Offline sync, real voice capture, prescription upload/review, regulator feeds, external notifications, licensing/legal approval, and production mobile readiness remain unimplemented.
- The tracker UI uses a local design-token theme, labeled/icon status indicators, expiry-month strips, count filters, keyboard-operable tabs, and larger form controls. High contrast and adjustable text size (80–200%, in 10% steps) are application-wide controls in the header, not tracker-only controls; both persist in browser storage and, for signed-in customers, sync to `GET/PUT /api/customer/accessibility-preferences` so they survive a page reload. Their interface labels have draft translations for the supported locales; fluent review, bundled Atkinson/Noto fonts, and full tracker-copy translation remain outstanding. Production routes/deep links, per-tab navigation stacks, notification routing, and native map handoff are not implemented by this UI pass.

The customer purchase-history view is an owner-only, read-only reference built from sales for which the customer agreed to have contact details stored. It does not recommend, preselect, or dispense a repeat medicine; the exact product and current eligibility must be reviewed again for every sale. Do not store diagnoses, prescriptions, or dosage instructions.

### Customer search privacy and medicine safety

Google Identity Platform manages the customer's phone identity; customers do not need an email address to sign in. When an order or sourcing request is submitted, the customer's name, contact details, delivery address, requested items, and any screenshot are stored with that request and shared with the selected pharmacy. Chat messages are saved in the selected pharmacy conversation. Do not include symptoms, diagnoses, or unrelated health records.

Search results and stock are supplied by participating pharmacies and can be out of date. Confirm the exact product, strength, price, and availability with the pharmacy. Prescription medicines require appropriate pharmacist review; test-environment review actions are simulations and do not authorize dispensing. This service does not diagnose, recommend treatment, confirm an order, arrange delivery, or collect online payment.

Provider-backed AI expansion should stay operational: local or de-identified inventory demand and expiry summaries, with owner opt-in and explicit source data. Keep customer identity, contact, order, and health details out of model requests; do not add diagnosis, treatment, dose, or medicine-substitution features. Any new Vertex AI call needs a documented allowlist, fixed validated output, quotas, monitoring, and a non-AI fallback. The local AI module lab only displays synthetic routing and abstention fixtures; it does not expand the production AI surface.

### Phase 0 AI and privacy foundation

The private medicine cabinet requires `FEATURE_MEDICINE_CABINET=true` and
migration `20261207_0023`. Expiry input accepts `MM/YYYY` and stores the final
calendar day of that month; the previous ISO date format remains accepted for
compatibility. Safety defaults use country `IN`, a 90-day minimum expiry window,
and `MEDICINE_SHARE_COUNTRY_ALLOW_LISTINGS=false`. Country, threshold, and
disclaimer can be configured per API deployment in `.env.example`, but
enabling the country setting does not authorize redistribution. The admin
recall registry requires migration `20261207_0024` and
`FEATURE_MEDICINE_RECALL_ADMIN=true`. Access requires a trusted Identity
Platform `platform_admin` custom claim and an MFA second-factor claim. Its
manual records are not matched to cabinet items or verified against an
authoritative source. No listing/transfer endpoint exists, and the API does
not clear any item for sharing. Use synthetic data only and obtain
country-specific legal/pharmacy review before changing policy or using real
data. Migration `20261207_0025` adds a mock clinic/pharmacy application and
audit queue for local development. It requires both
`APP_ENV=development` and `FEATURE_CLINIC_VERIFICATION_MOCK=true`; the owner
profile submits legal/license metadata and only the selected evidence file's
MIME type and byte size. The file contents never leave the browser. The
platform-admin review queue is MFA-protected, but mock approval is not real
licensing verification and is never used by cabinet safety, listing, or
transfer decisions. Keep the flag false outside local development.

The API now exposes server-side feature states at `GET /api/features`; all
roadmap flags default to disabled. Customer consent records and append-only
customer audit metadata are stored separately from health documents and
protected with PostgreSQL RLS. The consent API is customer-authenticated, and
the current records are limited to purpose, notice version, timestamps, and
resource metadata. The existing `audit_events` table and customer transaction
consent fields remain unchanged. Consent reads and changes are audited; later
sensitive-record reads/uploads must add their own audit events before the
corresponding feature is enabled.

A backend-only Claude gateway is present for allowlisted, public-catalog
matching. It requires the `claude_catalog_match` feature flag, a persisted
customer opt-in, a server-side secret, strict JSON validation with one retry,
emergency keyword blocking, and a bounded per-process request limit. The
feature-flagged customer catalog assistant uses a separate `/api/ai/chat` route
and requires persisted `ai_chat` consent; it can only return matches from the
selected pharmacy's public listings. It does not provide medical advice, and
the prompt is not retained by that route. Existing catalog and store-chat
behavior remains unchanged. A per-process limiter is not a shared production
quota; retain Cloud Armor protections and add a shared limiter before scaling
API replicas. The catalog-only route does not send reports, prescriptions,
clinical records, customer identity, contact, address, or order details to
Claude. Product-name terms can still reveal health interests, which is why the
feature requires explicit opt-in. This does not provide field-level
encryption, tamper-proof audit storage, or a full customer health data
export/deletion workflow; those remain prerequisites before storing medical
records.

The customer support assistant is separate from catalog AI:
`FEATURE_RAG_ANSWERS` enables local retrieval over reviewed app-help text and
does not send questions to an external model. Health questions receive a fixed
handoff prompt; recognized emergency phrases prioritize emergency services and
do not offer pharmacy chat. This keyword routing is not comprehensive medical
triage, and the assistant must not be used for emergencies or clinical
decisions.

## Accounts and things you must create

You need a Google account with permission to create a project and manage its billing, plus a registered domain whose DNS you can edit. You do **not** need a separate Firebase project or need to paste credentials, passwords, service-account keys, or secret values into chat.

1. **Google account, project, and billing.** Secure your Google account with 2-Step Verification. Sign in at [Google Cloud Console](https://console.cloud.google.com/), [create a project](https://console.cloud.google.com/projectcreate), link an active billing account, and set budget alerts. Budgets alert; they do not cap spending. GKE and Cloud SQL incur ongoing costs; check the [pricing calculator](https://cloud.google.com/products/calculator) before enabling them. Use your own project ID consistently in the commands and deployment placeholders below; do not share an account or create service-account keys.
   - [Billing account setup](https://cloud.google.com/billing/docs/how-to/manage-billing-account)
   - [Budgets and alerts](https://cloud.google.com/billing/docs/how-to/budgets)
2. **A domain name and DNS access.** Register a domain with a registrar (use [ICANN Lookup](https://lookup.icann.org/en) to check registration details), and confirm you can edit its DNS records. Choose the exact production hostname (for example, `store.example.com`) and use that same hostname for Identity Platform authorized domains, the DNS record, and every `__REQUIRED_DOMAIN__` placeholder. Registration and renewal are paid separately. Do not change DNS yet: first reserve the Google global static IP in deployment step 4, then point an `A` record for the chosen hostname to that IP. This scaffold does not configure IPv6 or a `www` hostname, so do not add an `AAAA` record or assume `www` will work.
3. **Google Cloud resources in that project.** No additional third-party cloud account is required, and the documented Cloud Build workflow does not require GitHub. You will create Identity Platform, Vertex AI, a VPC, Cloud SQL for PostgreSQL, GKE Autopilot, Artifact Registry, Secret Manager secrets, and dedicated IAM identities. These are not created by this code.
   - [Cloud SQL for PostgreSQL](https://cloud.google.com/sql/docs/postgres)
   - [GKE Autopilot](https://cloud.google.com/kubernetes-engine/docs/concepts/autopilot-overview)
   - [Artifact Registry](https://cloud.google.com/artifact-registry/docs)
   - [Secret Manager](https://cloud.google.com/secret-manager/docs)
   - [Vertex AI Gemini](https://cloud.google.com/vertex-ai/generative-ai/docs/model-reference/inference)
   - [Workload Identity Federation for GKE](https://cloud.google.com/kubernetes-engine/docs/how-to/workload-identity)
   - [Cloud SQL Auth Proxy](https://cloud.google.com/sql/docs/postgres/sql-proxy)
   - [Cloud Armor security policies](https://cloud.google.com/armor/docs/security-policy-overview)
   - [Firebase Authentication IAM roles](https://cloud.google.com/iam/docs/roles-permissions/firebaseauth)

## Deployment sequence

### 1. Prepare Identity Platform

In the Google Cloud project, enable Identity Platform and the email/password provider for store and platform-admin accounts, require verified email, and configure password reset and production email delivery. Enable and enforce TOTP multi-factor authentication for privileged accounts before launch. The web sign-in flow supports TOTP enrollment and challenges; the API independently requires a verified TOTP claim for owner/staff and an MFA claim for platform admins. A deployment without the matching Identity Platform MFA policy will deny workspace access. Also enable the phone provider for customer sign-in. Add the exact production hostname (without `https://` or a path) to Identity Platform's authorized domains. Register a Web app in that same project and record its public `apiKey`, `authDomain`, `projectId`, and `appId` for the frontend build as `VITE_IDENTITY_PLATFORM_API_KEY`, `VITE_IDENTITY_PLATFORM_AUTH_DOMAIN`, `VITE_IDENTITY_PLATFORM_PROJECT_ID`, and `VITE_IDENTITY_PLATFORM_APP_ID`. These are public client settings from the Identity Platform project, not credentials. The `authDomain` is commonly `<project-id>.firebaseapp.com` and is not automatically the custom website hostname.

Configure TOTP MFA in Identity Platform for store and administrator accounts and verify enrollment, sign-in challenge, and account-recovery procedures using synthetic identities. Configure SMS region policy and abuse protections/quotas for customer OTP, and keep each hostname authorized for reCAPTCHA. New customers choose **Create account** and enter first name, last name, and phone number before requesting an OTP; after verification the API stores their display name in Identity Platform and assigns the customer role. Returning customers choose **Sign in** and use phone plus OTP only. The client does not expose a pre-OTP phone-account lookup, which could disclose whether a number has an account. Phone entry provides country/calling-code selectors and normalizes numbers to E.164; Identity Platform SMS region policy and quotas still control delivery and may incur charges. Store and platform-admin access remains email/password only, with the second factor required. Before production, define a migration for any existing email-only customer accounts; this change does not automatically attach phone numbers or transfer account history. Test on the intended browser and Capacitor devices with synthetic accounts before enabling it for real users; this repository does not provision the provider or verify SMS deliverability.

The browser OTP flow reuses an invisible, risk-based reCAPTCHA verifier and rate-limits resend requests; Google can still request a challenge when its risk checks require one. Identity Platform test phone numbers intentionally do not deliver SMS. Verify real SMS delivery only with an authorized test destination in an isolated project, and account for SMS quotas and charges.

Configure sign-up abuse protections and restrict the Identity Platform web API key to the production hostname and required Identity Toolkit APIs where supported. The web config is public client configuration, not an Admin SDK credential. Do not download or use a service-account JSON key: the backend uses Application Default Credentials through Workload Identity.

### 1a. Configure Google Maps location search

Enable billing and the Google Maps JavaScript API, Places API, and Geocoding
API in the same Google Cloud project. Geocoding supplies the full address and
Indian pincode when a customer pins a map point. Create a map ID for Advanced
Markers. Set
`VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID` in `.env.local` for
local development and as the matching Cloud Build substitutions for
deployment. The Maps key is public client configuration, not a secret: restrict
it to the exact production website and Capacitor `https://localhost` referrer,
and restrict its API access to Maps JavaScript API, Places API, and Geocoding
API. Never place an unrestricted key in source control. Place suggestions are
restricted to India; customers can still use current location or city/locality
search if Maps is unavailable. If reverse geocoding is unavailable, the map
point remains usable for search but the address or pincode may not be shown.

### 2. Create private network and database

Create a VPC with Private Services Access and private connectivity for Cloud SQL. Create a PostgreSQL instance and database in `asia-south1`; enable automated backups, point-in-time recovery, deletion protection, maintenance windows, and appropriate storage autoscaling. Restrict connectivity to the private VPC. Keep the Cloud SQL Auth Proxy in front of every application/job connection.

Create three separate database login roles:

- `medicine_migrator`: owns schema objects and runs Alembic migrations only.
- `app_runtime`: used only by the API; it must not own tables, be a superuser, or have `BYPASSRLS`.
- `app_retention`: used only by the suspended retention CronJob.

Create these users through Cloud SQL's user management. Use unique, generated passwords. Put each role's username and password into separate Secret Manager secrets; grant access only to the matching GKE workload identity. Do not use the migration credentials in the API deployment.

After creating the database, grant the migration role `CONNECT` on the database and `USAGE, CREATE` on the `public` schema. Run the initial schema migration first. Then grant runtime and retention permissions as follows (replace `medicine` with your database name and run as a database administrator). Re-run appropriate grants after adding future tables:

Before migration:

```sql
GRANT CONNECT ON DATABASE medicine TO medicine_migrator;
GRANT USAGE, CREATE ON SCHEMA public TO medicine_migrator;
```

After migration:

```sql
GRANT CONNECT ON DATABASE medicine TO app_runtime, app_retention;
GRANT USAGE ON SCHEMA public TO app_runtime, app_retention;

GRANT SELECT, INSERT ON public.stores TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.privacy_settings TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medicines TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.customers, public.sales TO app_runtime;
GRANT SELECT, INSERT ON public.purchases, public.audit_events,
  public.privacy_request_log TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.workspace_collections TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.staff_invitations TO app_runtime;
GRANT UPDATE ON public.stores TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON public.online_orders TO app_runtime;
GRANT SELECT, INSERT ON public.store_chat_messages TO app_runtime;
GRANT USAGE, SELECT ON SEQUENCE public.medicines_id_seq,
  public.customers_id_seq, public.sales_id_seq, public.purchases_id_seq,
  public.audit_events_id_seq, public.privacy_request_log_id_seq,
  public.staff_invitations_id_seq, public.online_orders_id_seq,
  public.store_chat_messages_id_seq TO app_runtime;

GRANT SELECT ON public.stores, public.privacy_settings, public.customers,
  public.sales, public.purchases TO app_retention;
GRANT UPDATE ON public.customers, public.sales TO app_retention;
GRANT DELETE ON public.sales, public.purchases TO app_retention;
GRANT SELECT, DELETE ON public.online_orders, public.store_chat_messages TO app_retention;
GRANT INSERT ON public.audit_events TO app_retention;
GRANT USAGE, SELECT ON SEQUENCE public.audit_events_id_seq TO app_retention;
```

Do not grant blanket access to all future tables. For every new table, grant only the needed operations to each role and record those grants in a reviewed forward-only migration/release procedure. Keep the application role separate from the migration owner. `FORCE ROW LEVEL SECURITY` does not protect data from database administrators or a database role with owner/superuser/bypass privileges.

### 3. Create IAM identities and secrets

Create separate Google service accounts for the API, migration Job, and retention CronJob. Grant each Cloud SQL Client permission and only the Secret Manager access needed by its role; configure Workload Identity bindings for the matching Kubernetes service accounts. The API GSA needs `roles/firebaseauth.viewer` so the compatible Admin SDK can check Identity Platform token revocation. Staff invitations also require looking up Identity Platform users and changing custom claims to assign or revoke staff; grant only the needed user read/update permissions through a project custom role, rather than the broad Firebase Authentication Admin role. If you enable optional AI matching, grant only the API GSA `roles/aiplatform.user`; the backend uses its Workload Identity credentials and does not use an API key. Do not grant the API permission to read migration or retention secrets. For each of the three accounts, apply the following patterns with its own GSA/KSA/secret names:

```powershell
gcloud projects add-iam-policy-binding PROJECT_ID `
  --member="serviceAccount:GSA_EMAIL" `
  --role="roles/cloudsql.client"

gcloud projects add-iam-policy-binding PROJECT_ID `
  --member="serviceAccount:API_GSA_EMAIL" `
  --role="roles/firebaseauth.viewer"

gcloud projects add-iam-policy-binding PROJECT_ID `
  --member="serviceAccount:API_GSA_EMAIL" `
  --role="roles/aiplatform.user"

gcloud iam roles create medicineStaffAccess `
  --project=PROJECT_ID `
  --title="Medical store staff access management" `
  --permissions="firebaseauth.users.get,firebaseauth.users.update" `
  --stage=GA

gcloud projects add-iam-policy-binding PROJECT_ID `
  --member="serviceAccount:API_GSA_EMAIL" `
  --role="projects/PROJECT_ID/roles/medicineStaffAccess"

gcloud iam service-accounts add-iam-policy-binding GSA_EMAIL `
  --project=PROJECT_ID `
  --role="roles/iam.workloadIdentityUser" `
  --member="serviceAccount:PROJECT_ID.svc.id.goog[NAMESPACE/KUBERNETES_SERVICE_ACCOUNT]"

gcloud secrets add-iam-policy-binding DATABASE_USERNAME_SECRET `
  --project=PROJECT_ID `
  --member="serviceAccount:GSA_EMAIL" `
  --role="roles/secretmanager.secretAccessor"
```

Run the secret binding separately for that role's password secret. The API GSA gets only the API DB user/password secrets and SendGrid key; migration and retention GSAs get only their own DB credentials. Grant Artifact Registry Writer to the Cloud Build execution identity on the image repository, and Artifact Registry Reader to the GKE node identity if it does not already have access.

Create Secret Manager secrets for the three database role usernames/passwords and a SendGrid API key for staff/order email notifications. Grant the API GSA access only to its two database credential secrets and the SendGrid secret. Verify the invitation sender domain with SendGrid; `INVITE_FROM_EMAIL` must be an authorized sender. Set the required sender-email and public-domain placeholders in `deploy/k8s/10-config.yaml`. Never put the SendGrid key in a ConfigMap or source control. The Kubernetes templates refer to required secret-name placeholders. Also record your project ID, Cloud SQL instance name, database name, Artifact Registry repository, GKE namespace, and service-account emails for the template placeholders.

### 4. Enable APIs and create infrastructure

Enable the Cloud Build, Cloud SQL Admin, Kubernetes Engine, Artifact Registry, Secret Manager, IAM Service Account Credentials, Compute Engine, Service Networking, Cloud Storage, and Vertex AI APIs. Grant the Cloud Build execution identity permission to push to the specific Artifact Registry repository. Create that Docker repository and a GKE Autopilot regional cluster in `asia-south1` attached to the VPC. Enable the GKE Secret Manager CSI integration. Configure private nodes/network access, restricted control-plane access, and appropriate cluster logging/monitoring. Create and test a Cloud Armor policy with appropriate WAF and rate-limit rules; the GKE Services reference its name through `__REQUIRED_CLOUD_ARMOR_POLICY__`.

Create a dedicated `asia-south1` Cloud Storage bucket for public medicine product photos. Enable uniform bucket-level access, grant `allUsers` the `Storage Object Viewer` role only on this bucket, and grant the API Workload Identity only `Storage Object Creator` and `Storage Object Deleter` on this bucket. Public access prevention must allow this bucket policy; do not weaken controls on other buckets. Set `MEDICINE_IMAGE_BUCKET` in the API ConfigMap. Never store prescriptions, customer uploads, or private documents in this public bucket. Test image upload, replacement, unlisting, and deletion using synthetic products before publishing the web client.

Reserve a **global** static external IP and note both its name and address; the Ingress manifest uses the name. For example, after selecting the correct project with `gcloud config set project PROJECT_ID`:

```powershell
gcloud compute addresses create medicine-frontend-ip --global
gcloud compute addresses describe medicine-frontend-ip --global --format="get(address)"
```

At your DNS provider, create an `A` record for the exact hostname chosen in step 2, pointing to the displayed IP. Wait until DNS resolves to that IP before applying the Ingress manifests. Do not create an `AAAA` record unless you separately configure IPv6 support.

### 5. Build and push images

Install and authenticate the Google Cloud CLI (`gcloud`) and select the project. Build images with Cloud Build from the project root:

```powershell
gcloud builds submit --config cloudbuild.yaml `
  --substitutions=_ARTIFACT_REPOSITORY=medicine-images,_IDENTITY_PLATFORM_API_KEY=YOUR_WEB_API_KEY,_IDENTITY_PLATFORM_AUTH_DOMAIN=YOUR_AUTH_DOMAIN,_IDENTITY_PLATFORM_PROJECT_ID=YOUR_PROJECT_ID,_IDENTITY_PLATFORM_APP_ID=YOUR_WEB_APP_ID,_GOOGLE_MAPS_API_KEY=YOUR_RESTRICTED_MAPS_KEY,_GOOGLE_MAPS_MAP_ID=YOUR_MAP_ID .
```

The command runs the release-policy guard, backend tests/compile checks, frontend audit/lint/build, then pushes both images. Run the standard-library-only policy check locally with `python scripts/check_release_policy.py`. The check validates the configured `asia-south1` deployment references and rejects enabled development-auth bypass flags; it does not prove provisioned resource locations or data residency. Record the unique `BUILD_ID` from the build result; it is the image tag used by the manifests. Identity Platform and restricted Maps web values are public client settings; do not put database credentials or private keys in substitutions.

### 6. Fill deployment placeholders and migrate

In `deploy/k8s/`, replace every `__REQUIRED_...__` placeholder with the values you created. Check that the project/region/instance connection name and DNS name are exact. Confirm GKE Secret Manager CSI and Workload Identity are configured before applying.

Before applying any production manifest, run the configured-deployment gate:

```sh
python3 scripts/check_release_policy.py --deployment-ready
kubectl kustomize deploy/k8s
```

The deployment gate rejects unresolved `__REQUIRED_...__`/`YOUR_...`
placeholders, non-production or synthetic settings, invalid website origins,
wrong regional resources, and API/Ingress resources added to the base
Kustomize set. It intentionally fails in a fresh checkout until the deployment
templates are configured. Review the rendered Kustomize output and confirm the
project, namespace, image tags, secret references, database connection, and
production domain before applying it. This check is static; it does not verify
that cloud resources exist, IAM is correct, or the service is production-safe.

Apply the manifests and inspect the migration Job:

```powershell
kubectl apply -k deploy/k8s
kubectl logs job/schema-migration -n YOUR_NAMESPACE
kubectl get jobs,pods -n YOUR_NAMESPACE
```

After the Job succeeds, run the post-migration runtime/retention grants above as a database administrator (for example through the Cloud SQL Query Editor). The base Kustomize set excludes the API and Ingress so the API cannot start before the schema Job and database role grants/RLS have been reviewed. After successful migration and staging configuration, apply the API Deployment, wait for readiness, and then apply the Ingress:

```powershell
kubectl apply -f deploy/k8s/40-api.yaml
kubectl rollout status deployment/api -n YOUR_NAMESPACE
kubectl apply -f deploy/k8s/50-ingress.yaml
```

Wait for the Google-managed certificate and HTTPS Ingress to become active, then test only with synthetic data. Check `kubectl describe managedcertificate frontend-managed-cert -n YOUR_NAMESPACE` and `kubectl describe ingress medicine-application -n YOUR_NAMESPACE`; certificate provisioning can take time and requires the hostname's DNS to point to this Ingress IP. Confirm the Identity Platform authorized domain matches the hostname before testing sign-up. An optional in-process limiter covers mutating `/api/` and `/mcp/` requests; it is enabled in synthetic staging but disabled in the base production config, and its state is not shared across replicas. Configure Cloud Armor/WAF and production-wide rate limits before allowing public sign-up.

### 7. Validate before any real data

- Production public listings are fail-closed. Keep
  `VERIFIED_PUBLIC_STORE_IDS` empty until the store's current premise licence
  and responsible pharmacist credentials have been independently checked and
  documented. Before opening the service to customers, set the verified store
  IDs as a comma-separated value in the backend `app-config` ConfigMap, then
  restart/roll out the API and confirm only those stores are publicly visible.
  The application does not verify licences; this allowlist is not a substitute
  for an ongoing review, expiry, suspension, and complaint process.
- Create store test accounts, verify their emails, and test email/password sign-in, token expiry/revocation, password reset, and account recovery. Test customer sign-in with configured synthetic phone numbers and OTP.
- Verify API requests without a token, with unverified store email, with a customer email/password token, or with an unactivated phone token fail. Confirm verified phone OTP grants only customer access and verified email/password grants store access. Test every business operation with two owners and confirm neither account can read or mutate the other's data; inspect the database RLS policies and confirm `app_runtime` is not a table owner.
- Test inventory/sale/purchase concurrency, no-stock rejection, consent gating, customer export/erasure, audit events, and the retention job using disposable records.
- Configure and perform a backup restore into a separate test instance. Confirm restoration, retention, incident alerting, and account closure procedures.
- Obtain qualified Indian privacy, pharmacy, accounting, and security review. Confirm applicable DPDP requirements, notices and lawful basis, customer identity verification, record-keeping obligations, vendor contracts/sub-processors, region/data residency, backup retention, incident response, and the handling of medicine-linked customer data.

Do not unsuspend `privacy-retention` until its behavior, legal/accounting retention periods, and backup recovery have been tested. The job starts suspended and will anonymize customer contacts/delete transactions according to each store's settings. Only after approval, enable the schedule:

```powershell
kubectl patch cronjob privacy-retention -n YOUR_NAMESPACE `
  --type merge -p '{"spec":{"suspend":false}}'
```

## Local development

1. Create a non-production Identity Platform project with email/password enabled and MFA not required. Configure email verification.
2. Create a local PostgreSQL database and connect as its administrator in pgAdmin. Before running Alembic, create the roles that the customer storefront migration grants permissions to:

   ```sql
   DO $$
   BEGIN
       IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_runtime') THEN
           CREATE ROLE app_runtime NOLOGIN;
       END IF;
       IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_retention') THEN
           CREATE ROLE app_retention NOLOGIN;
       END IF;
   END
   $$;
   ```

   These local roles are grant targets only. If you later run the API or retention job using these roles, configure them as login roles with separate strong passwords and apply the documented least-privilege grants. Do not use these local setup instructions for production; provision production roles and credentials as described in the deployment steps.
3. Copy `.env.example` to `.env.local`; set the Identity Platform web app values in the `VITE_IDENTITY_PLATFORM_*` variables, restricted Maps key and map ID in `VITE_GOOGLE_MAPS_*`, and `VITE_API_BASE_URL=` (leave it blank to use Vite's `/api` proxy). Existing local `VITE_FIREBASE_*` values remain supported as a compatibility fallback; replace them with the Identity Platform names when updating your local configuration.
   For temporary local testing without email sign-in, set `VITE_DEV_AUTH_BYPASS=true` in `.env.local` and set `DEV_AUTH_BYPASS=true` in the backend process. The backend must also use `APP_ENV=development`; the two explicit flags are required. This creates fixed local owner/customer identities, not real accounts. Use only a local API and disposable test database—never use real customer data. Leave both flags false or unset outside local development.
   For an isolated, writable mock-data run without PostgreSQL, the API, Identity Platform, Maps, or provider credentials, use the dedicated demo mode instead:

   ```sh
   npm run test:demo
   npm run dev:demo
   ```

   Open `http://localhost:5174/` and choose a mock owner, staff, or platform-admin role; open `http://localhost:5174/shop`, choose a search area, and use **Customer sign in** then **Continue as mock customer** for the synthetic customer workflow. The demo uses port 5174 so it can run alongside the regular development server on port 5173. Synthetic workspace, inventory, customer requests, cabinet records, and preferences persist in this browser. Use **Reset mock data** in the signed-in header to clear the local test state. Each browser profile and installed app has separate mock data.

   The mock routes support local workflow testing across the implemented customer, owner, staff, and admin screens: listed-medicine search and requests, order review/manual mock billing, inventory and transactions, team permissions, profile settings, chat, privacy controls, cabinet/reminders/photo consent, fixture OCR/report text, prescription-review records, recall administration, and mock clinic verification. The customer **Care, labs & records** page exposes synthetic consultation, lab, health-record, test-payment, and delivery workflows alongside diagnostic category previews; the owner **Pharmacy OS** page exposes service queues, subscription, compliance, Capacitor-readiness, and deterministic AI dry-run screens. In the local demo, a customer can start a simulated payment only after the store confirms the request and issues a final bill; the owner advances the linked mock success, failure, or refund state. The pre-checkout safety shield does not query clinical services in local mode and explicitly says no health data was assessed. The order and workflow states persist in this browser and are auditable locally; they never contact a named provider or move money. Mock payment flows accept no payment credentials. Photo blobs stay in this browser/app's IndexedDB and are **not encrypted**; mock OCR returns fixture text and does not inspect the selected image.

   The local customer catalog also includes two synthetic sample items in each supported product category, with original vector illustrations marked **DEMO ONLY / NOT FOR SALE**. A separate pair of synthetic sample pharmacy listings demonstrates exact-product price comparison. Sample prices and availability are simulated; these fixtures are not real medicines and are not included in production catalog data.

   To test marketplace pack photos, sign in as the mock owner, open **Inventory**, upload a synthetic JPEG, PNG, or WebP (up to 5 MB) for a publicly listed demo medicine, then browse `/shop` as the mock customer. The photo is stored only in this browser's IndexedDB, is cleared by **Reset mock data**, and is not sent to GCP. For a deployed environment, product images require the separate public image bucket and API permissions described in the deployment section below; upload only images the shop has rights to use.

   These added pages are workflow simulations, not live integrations or production services. In the local demo checkout, customers can select or create synthetic family profiles; the mock API blocks an item when a saved allergy term appears in its listed name, generic, or brand. This simple text match is only a workflow test, not a complete allergy, interaction, or clinical safety assessment. Profiles and orders remain in browser storage. The mock UI cannot validate real OTP, external delivery, payment collection/reconciliation/refunds, teleconsultation/video, lab collection/results, subscription billing, AI/OCR accuracy, licensed interaction checking, clinical decisions, Maps, or Identity Platform. Sample provider names such as Razorpay are labels only: there is no SDK, checkout session, API call, payment state, refund, or payout outside local storage. SMS, push, email, payments, AI, Maps, and Identity Platform are not contacted in the isolated demo. Never enter real personal/health information or fulfill demo orders. This is a local QA build only; never deploy or distribute it.

   The deployed staging API can use synthetic records without the browser-only mock adapter. Use only a separate GCP project, Cloud SQL database, Kubernetes namespace, Identity Platform test users, and test-only secrets. Review the rendered config first with `kubectl kustomize deploy/k8s/staging`; replace every `__REQUIRED_...__` placeholder, set `SYNTHETIC_TEST_USER_IDS` to comma-separated test UIDs, and apply the staging overlay only after the staging checklist passes. The overlay enables synthetic-only prescription/clinic simulation and local notifications; its allowlist is required for those routes. Never put real customer or medical data in this environment.

   Before a real web or mobile build, remove or set `VITE_DEV_AUTH_BYPASS`, `VITE_DEMO_BUILD`, and `VITE_LOCAL_DEMO_DATA` to `false` in `.env.local`. `npm run build` and `npm run mobile:build` now stop if any local-only flag is enabled; the release pipeline also rejects these flags. The production web build replaces local demo data, mock API, diagnostic samples, and development-auth modules with empty/disabled stubs, then scans emitted JavaScript for known local fixture and dev-auth markers. Keep those fixtures and mock workflows in local demo builds and tests only.
4. Open two PowerShell terminals. In terminal 1, start the frontend:

   ```powershell
   npm ci
   npm run dev
   ```

   In terminal 2, configure and start the backend:

   ```powershell
   py -m pip install -r backend\requirements.txt
   $env:APP_ENV = "development"
   $env:DEV_AUTH_BYPASS = "true" # Only for local implementation testing; keep false otherwise.
   $env:GOOGLE_CLOUD_PROJECT = "your-test-project-id"
   $env:DATABASE_URL = "postgresql+psycopg://local_user:local_password@127.0.0.1:5432/medicine"
   $env:ALLOWED_ORIGINS = "http://localhost:5173"
   $env:PYTHONPATH = "backend"
   alembic -c backend\alembic.ini upgrade head
   uvicorn app.main:app --app-dir backend --reload
   ```

Use Application Default Credentials locally with `gcloud auth application-default login`. Never commit `.env.local`, passwords, tokens, or service-account private keys.

### Android and iOS app builds

The mobile app uses Capacitor to package the existing React/Vite client; it is
not a separate native UI. Before a mobile build, set these values in
`.env.local` (or the matching production environment):

- `VITE_API_BASE_URL`: the HTTPS origin serving `/api` (usually the public
  website origin when its reverse proxy serves the API).
- `VITE_PUBLIC_WEB_ORIGIN`: the HTTPS website origin. Email verification,
  password recovery, and staff-invitation links return to this website rather
  than an inaccessible mobile `localhost` URL.
- All four `VITE_IDENTITY_PLATFORM_*` web app settings.
- `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID`. Restrict the public
  key to your production website and the Capacitor `https://localhost`
  referrer, and enable only Maps JavaScript API, Places API, and Geocoding API
  for that key.

`npm run mobile:build` validates those settings, builds the web client, and
synchronizes it into the native projects; it does not sign or submit a store
release. To open the generated projects, use
Android Studio with `android/` and Xcode with `ios/App/`. The current app ID is
derived from the existing store name; verify it is available and replace it
with an identifier owned by your organization before publishing. The backend
`ALLOWED_ORIGINS` must include `https://localhost` for native API requests.
This WebView origin is not a supported hosted domain for browser-based
Identity Platform phone authentication; use an authorized HTTPS website for
web OTP, and treat native phone authentication as unverified until a supported
native flow is implemented and device-tested. The Kubernetes ConfigMap includes
this origin alongside the required production website placeholder.
Use Node.js 24 or newer for Capacitor 9. Android builds require Android Studio
and its Android SDK; iOS builds require macOS with full Xcode installed.

After physical-device testing, create an Android App Bundle (`bundleRelease`)
in Android Studio and sign it with an organization-controlled upload key; use
Play App Signing and keep the key/password outside the repository. In Xcode,
select the organization’s Team and bundle identifier, create an iOS Archive,
validate it, then upload through Organizer/App Store Connect. Increment the
platform version/build numbers for each submission. Complete the Play Console
Data safety form, Apple privacy details, health-app declarations, age rating,
store listing, screenshots, support contact, and privacy-policy URL using
accurate counsel-reviewed disclosures. Neither an unsigned local build nor
this repository proves store acceptance. Google/Apple developer enrollment,
certificates, and review are external steps and are not performed by this code.

For mock testing only, `npm run mobile:demo` builds the isolated demo-mode
client and synchronizes it to Capacitor without requiring production API,
Identity Platform, or Maps settings. Open the same Android Studio/Xcode
projects and run a **debug** build. The demo build uses synthetic role
selection and local-only data; it is not a production release. Do not install
it over a production app or distribute/sign it for release. Run
`npm run mobile:build` again before creating a real-data build.

Test email/password sign-up, verification, password reset, session persistence,
customer and owner roles, map/location search, upload fallbacks, and API error
handling on physical Android and iOS devices. Location permission is requested
only after the user selects the current-location action. Screen capture may not be
available in a mobile WebView; use the existing screenshot upload alternative.
The scaffold does not add push notifications, offline data, native payment,
or store listings. Store assets, signing credentials, privacy disclosures,
Apple/Google developer accounts, and app review are separate release steps.

### Identity Platform authentication errors

- For `auth/too-many-requests`, stop submitting sign-in, sign-up, password-reset, and verification requests. Identity Platform controls the lockout duration; the app cannot clear or bypass it. Wait for the temporary block to lift before retrying.
- For an incorrect email/password message, verify the account exists in the configured Identity Platform project, confirm Email/Password is enabled, and use **Forgot password?** if necessary. Accounts created in a different project cannot sign in here.
- In Google Cloud Console, confirm you are inspecting the same project ID configured as `VITE_IDENTITY_PLATFORM_PROJECT_ID`. Check Identity Platform usage and project configuration for unusual request volume or a mismatched project.
- Confirm Identity Platform and its email/password provider are enabled, email verification is configured, TOTP MFA is enabled, and the current development or production hostname is an authorized domain. Production owner/staff routes require a TOTP second-factor claim and platform-admin routes require an MFA claim; do not grant privileged claims to accounts that cannot complete the configured MFA flow.
- For customer phone OTP, confirm the phone provider is enabled, SMS is allowed for the destination country under the project's SMS region policy, the host is authorized for reCAPTCHA, and the project has available SMS quota. First-time phone sign-ins must complete customer registration; existing customer accounts sign in with OTP only. Customer identities cannot access store or platform-admin endpoints.
- Firebase's web phone-auth flow does not allow `localhost` as a hosted domain. Localhost is fine for ordinary UI development, but use an authorized HTTPS staging site to test live phone OTP. In the Firebase console for the same project as `VITE_IDENTITY_PLATFORM_PROJECT_ID`, open **Authentication → Settings → Authorized domains** and add the staging hostname only (for example, `staging.example.com`, without scheme or path). In Google Cloud **APIs & Services → Credentials**, restrict the Web API key used by `VITE_IDENTITY_PLATFORM_API_KEY` to that site's HTTP referrer (for example, `https://staging.example.com/*`) and allow the Identity Toolkit API. Keep using the separate Maps key for Maps. See [Firebase web phone-auth setup](https://firebase.google.com/docs/auth/web/phone-auth).
- If the app says Google could not verify the browser, Google rejected browser/app verification before checking the phone number. This does not mean a new number is invalid. Use the authorized HTTPS site rather than `localhost`, then check the matching project, domain, API-key referrer, phone provider, SMS region policy, and quota/billing. Firebase test phone numbers use fixed codes and do not send SMS.
- If no SMS arrives, do not keep retrying. Firebase test phone numbers do not send messages; confirm the destination is not a configured test number, then check the exact project, phone provider, E.164 number, SMS region policy, quota/billing, authorized domain, and the visible Identity Platform error. Invisible reCAPTCHA can still ask for a challenge when Google requires it.
- The web client supports TOTP enrollment and MFA sign-in challenges. The API does not enroll authenticators; it validates signed Identity Platform claims. Owner/staff API access requires a TOTP second-factor claim when the production advanced-security policy is enabled, while platform-admin access requires an MFA claim. Configure Identity Platform to enforce the corresponding factors; the API does not accept a local development bypass as proof of MFA.
- The frontend synchronously prevents overlapping authentication submissions in one browser tab. This reduces accidental duplicate requests but is not a replacement for Identity Platform abuse protections or server-side rate limiting.

### Real account data

Outside local demo development, the store workspace loads only from the authenticated API and PostgreSQL; it does not silently substitute sample data when a provider or database is unavailable. Local demos require explicit development-only auth bypass and are visibly marked; the offline workspace and the clinic, recall, and medicine-cabinet previews are read-only. Health Hub diagnostic categories and their selectable sample listings are local-demo-only; names, prices, collection labels, and sort order are synthetic and do not represent providers, available tests, bookings, results, or medical advice. Adding a sample only changes the local preview list. In a configured deployment, the WhatsApp launcher opens the selected pharmacy's published phone number with a generic draft; customers review and send it in WhatsApp, and conversations are not synced back to this app. Generic order-status templates can be sent by the Meta WhatsApp Business Cloud API only after explicit customer opt-in and provider/template configuration. Local demos do not contact WhatsApp. Prescription upload, phone ordering, and live checkout are not connected. The footer phone screen uses synthetic preview content; the official Apple App Store and Google Play badge artwork is displayed unchanged, but download buttons remain disabled because no store release or listing is available; QR codes are not configured. Payment-brand buttons are clickable previews that only show a status message; they do not open a payment flow, use a payment provider, or collect payment data. The best-practice cards describe current app boundaries and workflows, not guarantees of clinical outcomes or security. The optional database-backed seed scripts are documented in the backend README. Synthetic staging is allowed only with an isolated staging project/database, `APP_ENV=staging`, the dedicated staging overlay, and an explicit allowlist of test Identity Platform UIDs. It must never share production identities or data.

## Existing Supabase/local data

This deployment uses a new PostgreSQL schema. It does **not** migrate Supabase records or browser `localStorage`; a new account starts with an empty workspace. Historical legacy SQL from earlier Supabase prototypes is no longer kept in this repository; before switching an existing live store, arrange a separately reviewed, testable migration/export and reconciliation process.

## Dependency and supply-chain notes

- All runtime dependencies are justified in `package.json`; React Query, Radix primitives, framer-motion, recharts, zod, lucide-react, Capacitor plugins, and the Google Maps loader each have concrete call sites in `src/` (verified by grep). Keep this true when adding dependencies.
- CI runs `npm audit --audit-level=high` and a non-blocking `pip-audit` report, and the production build gate enforces a bundle-size ceiling via `PRODUCTION_BUNDLE_JS_BUDGET_BYTES` when set.
- `npm run check:i18n` now verifies every declared translation key exists in all 23 locale tables and reports the remaining draft-English fallback count.

## Security boundaries and open work

- `.env.example` documents safe adapter values: `VISION_SCANNER_MODE=synthetic_vlm`, `LAB_PARSER_MODE=synthetic_biomarker`, `LOGISTICS_TELEMETRY_MODE=simulated_gps`, `VOICE_AGENT_MODE=synthetic_voice`, `INSURANCE_ADAPTER_MODE=synthetic_policy`, `ANTI_COUNTERFEIT_MODE=synthetic_vision`, and `DEVICE_OCR_MODE=synthetic_vitals` are deterministic and limited to development or allowlisted staging identities; `ENABLE_ATOMIC_STOCK_RESERVATION=true` enables locked, transactional reservations for split orders. `ERASURE_EXECUTION_MODE=dry_run` is non-destructive by default; `enforce` remains blocked until staging/production and `RETENTION_POLICY_APPROVED=true`. `vertex_gemini` and `vertex_live` are recognized future adapters but do not call a live model.
- RLS protects tenant rows in PostgreSQL only when the runtime account is a non-owner, non-superuser role without `BYPASSRLS`; the API sets transaction-local `app.user_id` from the verified Identity Platform UID. Retention uses its separate account/policy.
- Cloud KMS envelope encryption protects secure-order contact/address fields and store-customer chat bodies when `GOOGLE_CLOUD_PROJECT` or a local development key is configured. Plain legacy chat rows remain readable for migration compatibility. Other sensitive datasets require separate encryption/key-policy work; Cloud SQL managed encryption at rest is not field-level encryption.
- Caregiver dashboard reads require the caregiver feature flag and an active patient-initiated link; cabinet and reminder-log access are constrained by RLS. The seven-day percentage counts active reminders with a recorded “taken” action against scheduled reminder opportunities; it is not evidence that a dose was actually taken. The schema has no patient city, dosing regimen for cabinet stock, or store-priced refill data, so those fields are intentionally not inferred. The refill control only starts a medicine search; the patient remains responsible for creating any pharmacy request.
- The local caregiver demo accepts only fixed synthetic accounts, keeps reminder and cabinet summary scopes separate, and creates alerts only in browser-local history after explicit alert consent and reminder-summary consent. It must not be used as evidence of real identity, caregiver authorization, adherence, or delivery of an alert.
- Patient vitals and insurance pre-check records are encrypted through `field_encryptor` and scoped by `app.user_id`; self-erasure inventories and removes both record types under the configured retention/erasure gates. Synthetic insurance estimates, GTIN formatting checks, device-screen samples, schedule previews, and weekly caregiver nudges are not clinical determinations. Critical vital thresholds produce fixed emergency guidance but do not replace emergency services, a clinician, or a functioning medical device. Caregiver check-in requests are recorded locally only; no provider dispatch occurs.
- The local demo home-vitals tracker requires a separate health-tracker consent, persists only synthetic/manual test records in browser-local mock storage, validates device fields server-side in the mock API, and deletes those records when consent is withdrawn. It is not connected to a device, health provider, or clinician, and its values are not interpreted.
- Customer consent is an operator attestation and stored timestamp/version, not proof that a customer understood or agreed. Identity verification for customer requests is also an operator attestation. Do not treat these checkboxes as automatic legal compliance.
- Owners must keep their shop's address details in the owner profile. Customer search and order forms no longer require a separate PIN entry; the shop's owner-maintained PIN is shown as part of the public address when the storefront is enabled.
- Customer order requests are not a checkout: there is no payment capture or email invoice delivery. Split-order stock reservations are optional and atomic; they do not confirm fulfillment. Shipment GPS/ETA and cold-chain readings are synthetic previews only, not a rider booking, provider update, or sensor reading. DPDP erasure stays non-destructive by default; enabling enforcement requires an approved retention policy and operational Identity Platform admin credentials. Screenshots are stored with the private order record and shown only in the customer's and assigned store's authorized order views. Prescription photo/review routes, where explicitly enabled in development or allowlisted synthetic staging, are test-only: uploads use synthetic records, AI extraction is skipped, and mock review decisions do not verify a pharmacist or authorize real dispensing. Vision and lab synthetic modes do not analyze real clinical data; local OCR/parser values remain unverified and must not guide treatment, substitution, or dispensing. Keep regulated-medicine flows disabled until qualified pharmacy/legal review and all required controls are complete.
- Optional AI matching requires explicit customer opt-in and a verified customer account. Search/chat text plus up to 250 public catalog names are sent to the configured Vertex AI Gemini regional endpoint; no customer email, address, or order fields are included. The model can only return allowlisted local medicine IDs or a safe support-intent label; the server builds fixed responses from store data. Known medical-advice/symptom keywords are skipped, but keyword filtering is not complete moderation. Do not enter symptoms, diagnoses, or personal details. AI never recommends medicines or provides diagnosis, treatment, or dosing advice.
- Public catalog search stores only a daily counter for a broad symptom-topic category and normalized selected region when a query matches exactly one supported category. It does not store raw search text, account IDs, or network addresses; owner analytics suppresses groups below five and removes aggregates after 90 days. This is a statistical search-interest estimate, not outbreak surveillance or clinical evidence. The PvPI endpoint has no patient-report intake: it only clusters records that already contain a trusted `ADVERSE_REACTION` signal plus a salt or batch, and otherwise returns no production signal.
- Medicine label summaries are not generated by AI and are displayed publicly only after a store owner submits the required pharmacist-review attestation, HTTPS manufacturer-insert link, and all four text sections. The attestation is not proof of pharmacist licensure or a guarantee of accuracy. Do not personalize label directions into dosing or treatment advice; users should check their exact product leaflet and seek professional advice.
- Vertex AI use may incur charges. Configure quotas, budgets, and Cloud Armor rate limits before public use; budget alerts are not spending caps. Selecting `asia-south1` is not a guarantee of data residency or in-region processing. Review current Vertex AI terms, data controls, model availability, and legal requirements before processing customer data. A production GCP project and Vertex configuration have not been verified from this workspace.
- Nearby pharmacy search requires each participating owner to save the store's latitude and longitude in its public profile. Owners can capture the current device location or enter coordinates manually. These exact coordinates become public map pins when the storefront is enabled; owners should use the shop entrance, not a private residence. Nearby searches include only participating stores with coordinates in the selected 25 km radius; stores without coordinates remain discoverable by city/locality. Customer coordinates are sent only in the nearby-search POST request and are not written to the application database; as with any web request, hosting/network observability may process request metadata.
- Email notifications contain no customer/order details; the owner dashboard contains the request details. Storefront/chat retention uses the configured customer-retention period when the scheduled job is enabled. Keep the CronJob disabled until its behavior and legal retention settings have been reviewed.
- DPDP erasure supports a dry-run inventory and append-only application hash-chain receipt. Enforced processing is gated by `RETENTION_POLICY_APPROVED=true`, anonymizes/deletes the scoped data described above, and disables rather than deletes the Identity Platform account; legal retention decisions and production credentials are external gates. The hash chain is not an externally anchored or privileged-operator-proof audit system. Push registration is consent-gated and revocation disables stored device tokens; Firebase/Apple provisioning, native-device verification, and delivery monitoring are outstanding. An optional in-process limiter covers mutating `/api/` and `/mcp/` requests, but is disabled in the base production config and is not shared across replicas; it is not a production-wide abuse control. An admin/database operator can access or alter data. Apply Cloud Armor and Identity Platform abuse protections, and complete qualified legal/security review before public launch.
- No production GCP project or live provider infrastructure has been provisioned or verified from this workspace. CERT-In VAPT, independent penetration testing, restore testing, live CDSCO/commercial drug and Jan Aushadhi price feeds, real Razorpay settlement/refund reconciliation, WhatsApp approval, ABDM gateway conformance, NABL lab/provider activation, teleconsultation and legal e-prescription approval, cold-chain and delivery partners, and Form 20/21 verification of `VERIFIED_PUBLIC_STORE_IDS` remain external pre-launch gates. All external adapter modes must be configured and contract-tested with approved providers; local synthetic success is not evidence of live service. Complete staging, monitoring, Cloud Armor, incident-response, pharmacy/legal review, and qualified professional review before real customer data.
- No production Cloud project, live Google identity flows, PostgreSQL migration/integration test, independent penetration test, or legal certification has been performed. Complete staging, restore, monitoring, Cloud Armor, incident-response, and professional review before entering real data.

