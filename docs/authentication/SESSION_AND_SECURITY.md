# Session & Authentication Security

- **Server-Side Verification:** [guards.ts](file:///d:/Project/Accounting%20ERP/src/server/auth/guards.ts) resolves sessions from HTTP headers (`headers()`) via `getAuth().api.getSession()`.
- **Cookie Security:** Managed by Better Auth + `nextCookies()` plugin (HTTP-only, `SameSite=Lax`, `Secure` in production).
- **Secret Hygiene:** Password hashes, session tokens, and reset tokens are never returned by APIs or written to `audit_logs` ([service.ts](file:///d:/Project/Accounting%20ERP/src/server/audit/service.ts)).
