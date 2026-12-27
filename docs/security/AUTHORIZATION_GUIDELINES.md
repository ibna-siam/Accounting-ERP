# Authorization Guidelines

**Server Guards ([guards.ts](file:///d:/Project/Accounting%20ERP/src/server/auth/guards.ts)):**
- `requireAuth()` — Verifies active Better Auth session (`401 UNAUTHENTICATED`).
- `requireOrganizationAccess(orgId)` — Verifies active `organization_members` (`403 FORBIDDEN`).
- `requireCompanyAccess(companyId)` — Verifies active `organization_members` + `company_members` (`403 FORBIDDEN`).
- `requirePermission(key, { organizationId, companyId })` — Enforces RBAC permission key (`403 FORBIDDEN`).
- Never rely on UI visibility alone; every API route and Server Action must call these guards.
