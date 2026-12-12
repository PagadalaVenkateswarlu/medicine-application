# Day-0 Pan-India Production Launch Sign-Off Checklist

- [ ] **Cloud and Security (`asia-south1`):** GKE Autopilot, Cloud SQL, GCS, Cloud KMS `pii-envelope-key`, and approved AI services are regional; CERT-In VAPT is passed; privacy retention remains suspended until backup/restore testing succeeds.
- [ ] **Release Policy Gate:** `python3 scripts/check_release_policy.py --deployment-ready` exits zero with `DEV_AUTH_BYPASS`, `VITE_DEMO_BUILD`, and `VITE_LOCAL_DEMO_DATA` disabled.
- [ ] **Clinical Guardrails:** Alembic migration `20261212_0026` is applied; `backend/scripts/seed_clinical_safety_rules.sql` is seeded only in the approved synthetic environment; `SYN-BATCH-001` is removed for real-data launch; Schedule X blocks and pharmacist OCR review are verified.
- [ ] **Web, Mobile and ABDM:** HTTPS domain is live; Android and iOS builds complete provider and store verification; ABDM production keys are active only after account and legal review.
- [ ] **Pharmacy Network and Payments:** `VERIFIED_PUBLIC_STORE_IDS` contains only independently verified pharmacy licence records; live Razorpay Route split-payment and refunds are tested separately; pharmacist and support war rooms are staffed for Day-0 operations.
