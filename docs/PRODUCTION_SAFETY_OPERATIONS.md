# Production Safety Operations

This repository remains a staged pharmacy marketplace scaffold. Provider credentials, KMS,
Redis, WhatsApp, and Razorpay must be configured before the related production endpoints can operate.

- Cloud KMS envelope encryption requires `GOOGLE_CLOUD_PROJECT`, with the `asia-south1`
  `medicine-dpdp-keyring/pii-envelope-key` key. A local-only `LOCAL_FIELD_ENCRYPTION_KEY` may
  be used for development fixtures only.
- Redis rate limiting requires `REDIS_URL`. The API fails closed for Redis-dependent
  production readiness but retains an in-process fallback for non-production resilience.
- Razorpay credentials and webhook secret must come from Secret Manager. Verify `T+1`
  settlement and linked-account requirements with Razorpay and qualified Indian counsel.
- WhatsApp credentials must come from Secret Manager. Emergency intent only escalates to
  a review queue and directs the user to emergency services; it is not an automated diagnosis.
- No test or synthetic identity may be enabled in production.
