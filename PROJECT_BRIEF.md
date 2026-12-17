# Project Brief — MedVaidya Marketplace (working name)

This file is the durable overview of goals. It complements the existing
docs (PRODUCT_REQUIREMENTS.md, ARCHITECTURE.md, DESIGN_SYSTEM.md, ERD.md,
COMPLIANCE_MATRIX.md, RULES_ENGINE.md, AUDIT.md). Those remain authoritative
for safety/compliance detail; this is the product direction summary.

## Vision
A "world best" medical application for India (Andhra Pradesh first), built as
one product with three variants rather than three unrelated apps:

1. Mobile app (Capacitor → Play Store / Apple App Store)
2. Responsive website (PWA-able web app)
3. Medical shop app (for pharmacy staff: selling/buying medicine, inventory,
   fulfilment)

## How we build (user's direction)
- Research current medical apps (Apollo, Truemed, etc.) on the web; understand
  their features and take the best ones. Implement in our own way — do not
  copy verbatim. Add our own ideas and recent AI capabilities.
- Any advanced technology is acceptable; no fixed stack constraint.
- Improve/extend the existing codebase — the flow is largely already built.
- Dashboard must be advanced, visual, production-grade and real-feeling — not
  a text-based admin panel and not a generic "AI-generated" look. Research
  competitor websites for strong UX patterns and incorporate them.
- Requirements will arrive as checkpoints; plan first when the work is
  non-trivial, then implement. Do not make destructive/security-risk changes;
  preserve existing behavior and safety constraints.

## Product scope (from PRODUCT_REQUIREMENTS.md)
Marketplace of independent pharmacies: find products → request from a chosen
pharmacy → pharmacist review for Rx items. Users: patient, caregiver,
pharmacist, partner pharmacy, delivery partner, doctor (approved workflows),
support agent, compliance admin. Phased: P1 MVP, P2 services, P3 ecosystem
(ABDM/ABHA etc.). Provider data and prescriptions are synthetic fixtures
until approved, with `DEMO ONLY`/`MOCK` labelling.

## Hard constraints (do not violate)
See memory: `medicine-app-safety-constraints`.
- No diagnose/prescribe/recommend/substitute/dose advice. AI is bounded admin only.
- Rx requires eligible patient-matched current prescription + pharmacist review.
  Never exceed prescribed quantity. No Schedule X / NDPS sales.
- OCR is untrusted extraction; mock matches are not verification.
- No payment credentials (UPI PIN/OTP/card/CVV); provider-hosted payments only.
- Purpose-based consent, minimum data, audit, export/delete. No ad trackers.
- Server-side authorization/RLS; never trust client flags. No silent mock mode in production.
- Every simulated output labelled `DEMO ONLY`/`MOCK`.

## Stack & commands
React 19 + Vite + Tailwind v4, Capacitor 9, FastAPI + PostgreSQL, React Query,
framer-motion, recharts, Radix, zod. Tests: `npm run test:demo` (node --test);
backend: `bash scripts/run-backend-tests.sh`; lint: `npm run lint`.
Build: `npm run build` (runs scripts/build-production.mjs with a production
policy gate — do not bypass).
See memory: `medicine-app-tech-stack`.

## Open questions to resolve as requirements arrive
- Which existing flow/screen is the priority for improvement?
- Which competitor apps/features to benchmark first?
- Which AI capabilities are in scope (bounded admin vs anything clinical)?
- Release order/variant priority (mobile vs web vs shop app).
