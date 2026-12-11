# MedVaidya Marketplace Product Requirements

Status: working PRD for synthetic development and review. The product name is
provisional. This document is not legal advice, a licence, or approval to
process real customer or medicine data.

## 1. Product summary

Build an India-first, privacy-conscious marketplace that lets customers find
participating pharmacies, compare their public listings, and send a request to
a selected store. Pharmacies remain responsible for their licence, stock,
pharmacist review, pricing, and dispensing. The product must not imply that a
request is a confirmed order, paid transaction, or scheduled delivery.

The existing React/Vite web application, FastAPI API, PostgreSQL database, and
Capacitor shells are the compatibility baseline. The responsive site is not
yet a verified installable PWA or production-ready native app. New journeys must preserve
existing owner, staff, customer, inventory, order-request, privacy, and consent
behavior. Provider integrations and clinical data are synthetic fixtures until
their providers, source licences, qualified review, and operational controls
are approved.

## 2. Users and outcomes

| User | Primary outcome |
|---|---|
| Patient/customer | Find a listed local product, understand the store-reported price and availability, and request it from a chosen pharmacy. |
| Caregiver | Manage only explicitly shared family workflows and act within the patient's consent and permissions. |
| Pharmacist | Review prescription material and safety escalations before any regulated fulfilment decision. |
| Partner pharmacy | Maintain its own public profile and stock, receive requests, and manage its fulfilment queue. |
| Delivery partner | Receive only the minimum fulfilment details after an authorized handoff. |
| Doctor | Provide care through an approved clinical workflow; the marketplace does not represent an unconfigured consultation or prescription as real. |
| Support agent | Resolve service issues without diagnosing, prescribing, or seeing unrelated health data. |
| Compliance administrator | Review eligibility evidence, complaints, and audit records with least privilege and human decision-making. |

## 3. Product principles and hard constraints

1. Do not diagnose, prescribe, recommend a medicine, suggest a substitute, or
   generate dose/treatment advice. AI may assist bounded administrative work;
   a qualified human makes clinical decisions.
2. Never create an order for an Rx-required item without an eligible,
   patient-matched, current prescription and pharmacist review. Never dispense
   more than the verified prescribed quantity. Never sell Schedule X or
   prohibited narcotic/psychotropic items. Rules must be supported by approved
   sources and counsel review before use with real products.
3. Keep prescription OCR as untrusted extraction. Human review is required;
   a mock registry match, OCR result, or test pass is not verification.
4. Do not collect UPI PINs, OTPs, card numbers, CVVs, or payment credentials.
   Payment stays in a provider-hosted flow; no real collection until a provider
   and merchant model are approved.
5. Collect the minimum personal data for a stated purpose. Use purpose-based
   consent, withdrawal, access/export, deletion, retention, and audit controls.
   No advertising trackers or third-party health-data sharing.
6. Every simulated provider, product, prescription, status, result, and
   compliance mark must be visibly labelled `DEMO ONLY` or `MOCK`. Synthetic
   testing must be isolated from production data and APIs.
7. Respect the current authorization model, tenant ownership predicates, RLS,
   and server-derived roles. Do not rely on client flags as enforcement.

## 4. Scope and requirements

### P1: MVP scope

- **Catalog and search:** Search store-listed products by brand/name and
  category; show strength/form, store-reported price, availability, expiry/
  batch where verified, manufacturer, and schedule/Rx labels where sourced.
  Typo correction remains customer-selected. Similarity is not proof of
  equivalence; substitution is not automatic.
- **Cart and request:** Collect a request for a selected pharmacy, show
  itemized store-reported values, capture consent, and provide request status.
  A request is not checkout, payment, reservation, or fulfilment. Payment,
  coupons, tax invoices, returns, and delivery are provider/legal-dependent.
- **Prescription:** Upload only after explicit purpose consent. OCR output is
  editable/untrusted. Prescription identity, expiry, patient match, quantity,
  reuse, and prescriber credentials require a supported verification process
  and pharmacist decision. Do not provide an “order now, doctor later” path.
- **Pharmacy fulfilment:** Store request and pharmacist workbench must show
  clear pending/review/rejected states. Do not reserve or dispense stock until
  the order and inventory state machine is implemented and approved.
- **Health basics:** Optional family profiles, records, reminders, and support
  remain purpose-consented and scoped. Reminder text must be user-entered and
  replayed verbatim; missed-dose copy is “Check with your doctor or pharmacist.”
- **Safety rules:** Hard blocks are server-side, fail closed, versioned, and
  auditable. Allergy, pregnancy/lactation, age, organ-function, duplicate
  therapy, interaction, and dose checks require validated data/rules. Unknown
  or uncertain results route to a pharmacist; they never become clearance.
- **Privacy and transparency:** Show the responsible seller/pharmacy and
  available licence/pharmacist details only after real verification. Provide
  consent withdrawal, export/deletion, grievance escalation, and privacy
  notices subject to qualified review.

### P2

Price comparisons and substitution consent, batch/expiry authenticity and cold
chain, hyperlocal inventory/pickup, doctor consultation, labs, chronic-care
refills, loyalty, support SLAs, voice and regional-language workflows,
caregiver/device flows, and urgent pharmacist review. None may silently
activate from synthetic data.

### P3

ABDM/ABHA integrations, optional subscriptions, additional care services,
partner APIs/SDKs, corporate/insurer billing, and evaluated operational
analytics. Use official sandboxes until production terms, integrations, and
legal review are complete.

## 5. Acceptance criteria for the synthetic P1 test path

These criteria exercise only local fixtures and do not authorize a real
transaction:

- Missing, expired, patient-mismatched, or reused Rx cases are blocked.
- Requested quantity greater than the synthetic prescribed quantity is
  blocked.
- Prohibited Schedule X/NDPS cases are blocked without an override path.
- Synthetic pregnancy, allergy, interaction, age, or organ-function flags
  route to pharmacist review and do not produce medicine advice.
- A non-Rx request remains a request only; it is not shown as dispensed, paid,
  or delivered.
- Payment success, payment failure, refund, delivery, and provider callbacks
  use synthetic identifiers only and never collect credentials or contact
  external systems.
- Every mock provider and output says `DEMO ONLY`; the UI explains that a test
  result is not legal, clinical, financial, or launch approval.

The local full-marketplace prototype exposes UI journeys across the P1-P3
feature groups, and the scenario runner checks selected synthetic rule
outcomes. These client-side demonstrations do not test the real order API or
database, and do not mean the underlying production modules are complete. See
[`COMPLIANCE_MATRIX.md`](./COMPLIANCE_MATRIX.md) for executable and outstanding
controls.

## 6. UI journeys

1. **Find a medicine:** choose a search region, search listed products, review
   exact product/strength and store-reported information, then select a
   pharmacy. Do not show inferred substitutions or unsupported safety claims.
2. **Request an item:** review seller, selected items, address/contact purpose,
   and request status; submit only after consent. Clearly state the pharmacy
   must confirm availability and any required pharmacist review.
3. **Prescription review:** provide purpose notice and consent, upload an
   allowed file, confirm extracted fields, submit for pharmacist review, and
   show pending/rejected/approved review state. No payment or dispense follows
   from OCR or a mock review.
4. **Pharmacy workbench:** show requests, prescription evidence, extracted
   fields with confidence, rule flags and provenance, and explicit human
   decisions. Require a second authorized action for any later dispense state.
5. **Local feature test:** open Pharmacy OS or Customer Services, choose
   Marketplace safety tests, run the named synthetic cases, inspect the
   expected block/review result, and see the mock provider names and limits.
6. **Support and grievance:** identify the service issue, provide a ticket
   reference and escalation route, and keep clinical questions directed to a
   qualified pharmacist/doctor.

## 7. Data, API, and architecture references

- Target architecture and adapter boundaries: [`ARCHITECTURE.md`](./ARCHITECTURE.md).
- Proposed entities, relationships, invariants, and additive migration order:
  [`ERD.md`](./ERD.md).
- Rules engine safety invariants: [`RULES_ENGINE.md`](./RULES_ENGINE.md).
- Compliance gaps and test traceability: [`COMPLIANCE_MATRIX.md`](./COMPLIANCE_MATRIX.md).
- FastAPI generates its OpenAPI document from the implemented API at
  `/openapi.json`. The generated document describes current routes only; it is
  not a specification that unimplemented P1/P2/P3 routes exist. New external
  contracts must be reviewed and versioned before adding provider integrations.
- Preserve current endpoints during migration. Add normalized order, Rx,
  batch, payment, and audit records through forward-only migrations with
  matching RLS policies, exact role grants, indexes, constraints, and tests.

## 8. Phased backlog and release gates

| Phase | Deliverables | Exit criteria |
|---|---|---|
| P0: decisions and readiness | Confirm brand/geography; source and provider licensing; pharmacy onboarding and pharmacist verification; legal/privacy review; data retention and grievance model; threat and deployment review. | Named accountable owners, approved sources/providers, and documented legal assumptions. No production data. |
| P1: MVP | Catalog/search, request flow, consent, prescription intake/review, basic health tools, pharmacist workbench, safety-rule boundary, privacy/audit, support and mock acceptance fixtures. | Required safety tests pass against server/database enforcement; unknown rules fail closed; cross-tenant/privacy tests pass; qualified review and release gates are complete. |
| P2: service expansion | Batches/authenticity, logistics, care, labs, chronic care, pricing, support, and language/accessibility expansion. | Provider contracts, human operations, fallback behavior, performance and accessibility gates pass per feature. |
| P3: ecosystem | ABDM, subscriptions, additional services, partner APIs, corporate/insurer billing, and analytics. | Official sandbox validation, consent/security review, partner contracts, operational runbooks, and independent testing. |

Each phase starts with a written decision log. Current open decisions include
the product name, first service area, licensed drug/interactions source,
prescriber-registry validation source, payment gateway/merchant model, courier
and communications providers, retention periods, and counsel's interpretation
of applicable Indian rules. Synthetic provider labels are placeholders, not
vendor selections.

## 9. Metrics and non-goals

Measure prescription-review turnaround, on-time delivery, safety-block rate,
substitution consent, refill adherence, complaint resolution, accessibility
completion, and p95 performance only after event definitions and privacy-safe
measurement are approved. Do not optimize for prescription conversion or
medicine volume at the expense of safety.

This PRD does not certify compliance with the Drugs and Cosmetics Act/Rules,
draft e-pharmacy rules, Consumer Protection rules, DPDP Act/Rules, telemedicine
guidelines, ABDM requirements, PCI obligations, or state licensing. Applicable
law, commencement, and state-specific interpretation must be verified by
qualified Indian counsel and pharmacy professionals before activation.
