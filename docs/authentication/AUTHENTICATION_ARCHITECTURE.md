# Authentication Architecture

**Phase:** 4 | **Provider:** Better Auth + Drizzle ORM (Neon PostgreSQL)

- **Handler:** [route.ts](file:///d:/Project/Accounting%20ERP/src/app/api/auth/%5B...all%5D/route.ts) delegates `/api/auth/*` to `getAuth()` in [index.ts](file:///d:/Project/Accounting%20ERP/src/lib/auth/index.ts).
- **Client SDK:** [client.ts](file:///d:/Project/Accounting%20ERP/src/lib/auth/client.ts) exports `signIn`, `signUp`, `signOut`, `useSession`, `requestPasswordReset`, `resetPassword`, `changePassword`, `updateUser`, `listSessions`, `revokeSession`, `revokeOtherSessions`.
- **Flows Implemented:** Registration (`/register`), Login (`/login`), Forgot Password (`/forgot-password`), Password Reset (`/reset-password`), Account/Profile/Password/Session management (`/account`).
- **Email Boundary:** [index.ts](file:///d:/Project/Accounting%20ERP/src/lib/email/index.ts) integrates Resend when `RESEND_API_KEY` + `EMAIL_FROM` are set; otherwise logs a structured warning without faking delivery.
