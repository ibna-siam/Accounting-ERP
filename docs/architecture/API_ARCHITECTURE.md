# API and Service Architecture

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Hybrid Server Actions + Route Handlers Pattern

- **Next.js Server Actions:** Primary mutation channel for first-party React UI forms (Invoices, Bills, Journals, COA, Settings), wrapped in a standardized `createTenantAction(permission, zodSchema, handler)` wrapper.
- **Next.js Route Handlers (`/api/v1/...`):** Used for:
  - Better Auth endpoints (`/api/auth/[...all]`).
  - Presigned upload/download redirects & streaming exports (CSV/PDF).
  - External webhooks & future Public REST API (P3).

---

## 2. Standard Request Pipeline & Middleware

Every authenticated Server Action and Route Handler executes this deterministic pipeline:
1. **Parse & Validate (Zod):** Reject malformed payloads with structured `400 VALIDATION_ERROR`.
2. **Authenticate (Better Auth):** Resolve `userId` from HTTP-only session cookie; reject `401 UNAUTHENTICATED`.
3. **Resolve Tenant Context:** Read active `organizationId` & `companyId` from server-validated context; verify `CompanyMember` exists (`403 FORBIDDEN` if not).
4. **Authorize (RBAC):** Check required permission(s) against user's Role (`403 INSUFFICIENT_PERMISSIONS`).
5. **Rate Limit (Redis):** Sliding-window rate limiting per `userId` / IP on auth, upload, and export endpoints (`429 TOO_MANY_REQUESTS`).
6. **Execute Domain Service (with Idempotency & DB Transaction):** Financial mutations require `idempotencyKey` and run inside `db.transaction()`.

---

## 3. Conventions: Pagination, Filtering, Sorting & Errors

- **Cursor / Offset Pagination:** Standard list queries return `{ items, totalCount, page, pageSize, hasNextPage }` (default `pageSize = 25`, max `100`).
- **Filtering & Sorting:** Strongly typed Zod filter objects (`status[]`, `dateFrom`, `dateTo`, `search`, `contactId`, `sortBy`, `sortDir`).
- **Standard Error Envelope:**
  ```typescript
  type ApiError = {
    code: "VALIDATION_ERROR" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "PERIOD_LOCKED" | "UNBALANCED_JOURNAL" | "CONFLICT" | "INTERNAL_ERROR";
    message: string;
    details?: Record<string, string[]>;
  };
  ```
- **Webhooks (P3):** Outbound events (`invoice.posted`, `payment.received`, `bill.approved`) signed with HMAC-SHA256 (`X-Signature-256`) and delivered by BullMQ with exponential backoff.
