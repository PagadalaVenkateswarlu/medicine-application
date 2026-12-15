# Changelog

## Unreleased

### Frontend
- Added the Clinical Serenity design token system and fluid, high-contrast accessibility scaling.
- Added reusable KPI, status, empty-state, modern sub-tab, slide-over drawer, and neutral payment primitives.
- Added consumer web, native mobile, and pharmacy POS shells with role-aware navigation and gated staging tools.
- Added the public Medicine Awareness Hub, dedicated Health Hub dashboard, and pharmacy POS command center.
- Added the community feedback modal across all product variants.

### Backend and platform
- Added PII-scrubbed community feedback submission and MFA-only triage APIs.
- Added forward-only RLS feedback storage and least-privilege app-runtime grants.
- Added BaseHealthAgent, MCP-compatible contracts, pre-LLM guards, tenant quotas, and minimized SHA-256 audits.
- Added release-policy checks for payment brands, RLS enforcement, regions, placeholders, and local bypass flags.

### Pre-release sign-off checks
- [ ] `npm run lint`
- [ ] `npm run test:demo`
- [ ] Production build with local demo/dev flags disabled
- [ ] `python scripts/check_release_policy.py`
- [ ] `python scripts/run_ai_redteam_suite.py`
- [ ] `pytest -q backend/tests`
- [ ] `bash scripts/verify_staging_kustomize.sh`
- [ ] Independent pharmacy, privacy, security, and legal review
