# Application Bug Register

| Issue ID | Module | Severity | Description | Root Cause | Fix | Verification | Status |
|---|---|---|---|---|---|---|---|
| AUTH-01 | Authentication | Critical | Signup/Login failed when accessed via `localhost:3000` vs `127.0.0.1:3000` | Missing `trustedOrigins` in Better Auth config | Added `buildTrustedOrigins()` in `src/lib/auth/index.ts` | Automated unit test + build verified | Fixed |
| AUTH-02 | Authentication | High | `sendOnSignUp` ran even with no email provider configured; full 141-table schema passed to adapter | Unconditional `sendOnSignUp: true` and wildcard schema import | Scoped adapter to 4 auth tables and gated `sendOnSignUp` on Resend env | Build + typecheck verified | Fixed |
| AUTH-03 | Auth UI | High | No Confirm Password check; missing `router.refresh()` after login/register; unhandled fetch rejection could freeze button | Incomplete client handlers | Updated `/login`, `/register`, `/forgot-password`, `/reset-password` | Typecheck + build verified | Fixed |
| AUTH-04 | Account | Medium | No UI for viewing or revoking active sessions | Exported helpers unused | Wired `listSessions`/`revokeSession`/`revokeOtherSessions` in `/account` | Typecheck + build verified | Fixed |
| SEC-01 | Next.js Headers | Medium | Default Next.js config lacked clickjacking/MIME/referrer headers | Missing `headers()` in `next.config.ts` | Added `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` | Build verified | Fixed |
| CFG-01 | Email Delivery | Medium | `RESEND_API_KEY` and `EMAIL_FROM` not configured in `.env.local` | Manual external provider setup pending | Graceful fallback logging + clear UI notice | Manual config required | Deferred |
