# Security Architecture

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Authentication & Session Security
- **Better Auth:** Secure password hashing (Argon2/scrypt), HTTP-only `Secure` `SameSite=Lax` session cookies, CSRF protection on state-changing requests, and optional TOTP MFA (strongly recommended for `ORG_OWNER` and `COMPANY_ADMIN` roles).
- **Session Revocation:** Immediate session invalidation on password change, MFA reset, or member removal.

## 2. Authorization & Tenant Isolation
- **Deny-by-Default RBAC:** Every endpoint/Server Action declares its required permission; missing permission checks fail closed.
- **No Client-Trusted Tenant IDs:** `organizationId` and `companyId` are always verified against the user's `CompanyMember` / `OrgMember` record on the server.
- **Zero Cross-Tenant Leaks:** Generic `404 Not Found` returned when an entity ID does not exist in the active `companyId`.

## 3. Data & Injection Protection
- **SQL Injection Prevention:** 100% parameterized queries via Drizzle ORM (`eq`, `and`, `sql` tagged templates); zero raw string-interpolated SQL.
- **Input Validation:** Strict Zod schemas on all inputs; React automatic escaping + strict Content-Security-Policy (CSP) headers against XSS.
- **Financial Data Protection:** TLS 1.2+ in transit (Neon & Vercel enforced), AES-256 encryption at rest (Neon PostgreSQL & Neon Object Storage). Sensitive fields (tax IDs, bank account numbers for batch export) masked in UI (`****1234`) and redacted in application logs.

## 4. File Access Security (Neon Object Storage)
- Private buckets only; zero public URLs for accounting documents.
- Short-lived presigned URLs (5 min PUT, 60 sec GET) issued only after RBAC + `companyId` verification.
- Strict MIME allowlist, file size limits, and sanitized filenames.

## 5. Audit Logging, Secrets & Disaster Recovery
- **Immutable Audit Logs:** Append-only `audit_logs` capturing actor, timestamp, IP, action, and before/after JSON diffs.
- **Secrets Management:** Environment variables managed via Vercel and Railway/Render secret stores; Neon Storage credentials rotated periodically.
- **Backup & DR:** Neon PostgreSQL point-in-time recovery (PITR) + branch-based pre-migration snapshots. Remember: Neon PITR restores Postgres only, so `documents` uses soft-delete (`ARCHIVED`) to preserve Object Storage integrity.
