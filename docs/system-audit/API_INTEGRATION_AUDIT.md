# API & Integration Audit

- **REST API Surface:** Consistent Zod validation, company/organization RBAC guards, correlation IDs, and structured error payloads (`toErrorPayload`).
- **Webhook Foundation:** Added `src/lib/integrations/webhooks.ts` defining 8 core domain event types, `generateWebhookSecret()`, `signWebhookPayload()`, and `verifyWebhookSignature()`.
- **External Providers:** Neon PostgreSQL (live), Neon Object Storage (configured), Upstash Redis (configured). **Resend** (`RESEND_API_KEY`, `EMAIL_FROM`) requires manual credentials for live password-reset & verification emails.
