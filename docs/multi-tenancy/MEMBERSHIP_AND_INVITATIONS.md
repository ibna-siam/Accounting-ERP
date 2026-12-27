# Membership & Invitations

- **Service ([service.ts](file:///d:/Project/Accounting%20ERP/src/server/invitations/service.ts)):**
  - `createInvitation()` generates a 32-byte random token, stores only its SHA-256 `tokenHash`, sets a 7-day expiry, and dispatches via `sendTransactionalEmail()`.
  - `acceptInvitation()` verifies pending status, expiration, and exact email match with the signed-in user, then grants `organization_members` (and `company_members` **only** if `companyId` was explicitly specified).
  - `revokeInvitation()` cancels pending invitations with audit logging.
