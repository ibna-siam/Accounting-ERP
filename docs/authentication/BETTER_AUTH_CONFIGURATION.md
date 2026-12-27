# Better Auth Configuration

**Source:** [index.ts](file:///d:/Project/Accounting%20ERP/src/lib/auth/index.ts)

- **Adapter:** `drizzleAdapter(getDb(), { provider: "pg", schema })` using `user`, `session`, `account`, `verification` tables ([auth.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/auth.ts)).
- **Password Policy:** Minimum 10 characters, maximum 128; `revokeSessionsOnPasswordReset: true`.
- **Session Policy:** 7-day expiration (`604800s`), 24-hour renewal age (`86400s`), 5-minute cookie cache.
- **Rate Limiting:** Built-in Better Auth rate limiting (`window: 60s`, `max: 20`).
- **Required Env Vars:** `BETTER_AUTH_SECRET` (32+ chars), `BETTER_AUTH_URL`.
