# Pan-India Deployment Gate

Before a real-data launch:

1. Configure Identity Platform, Cloud KMS, Memorystore, Cloud SQL, and Secret Manager.
2. Replace placeholder domains, API keys, maps configuration, and regional network addresses.
3. Run database migrations and SQL grants as the migration role.
4. Verify `app_runtime` is not owner and has `NOBYPASSRLS`.
5. Run independent privacy, pharmacy, payments, accessibility, and penetration reviews.
6. Confirm CDSCO recall data, renal rules, interaction data, and clinical sources with a
   licensed pharmacist or qualified clinical reviewer.
7. Exercise backup/restore and rollback in a staging cluster.

Schedule X medicines remain blocked. H/H1 medicines require pharmacist review. The app does
not provide a substitute, dose recommendation, or autonomous dispensing approval.
