# Tenant Isolation

- **Zero Client Trust:** Every protected API route (`/api/organizations`, `/api/companies`, `/api/tenants/switch`, `/api/invitations`, `/api/roles`) derives `user.id` from the server-side Better Auth session and validates membership via [guards.ts](file:///d:/Project/Accounting%20ERP/src/server/auth/guards.ts).
- **Explicit Company Boundary:** Organization membership never implies automatic access to every company; `requireCompanyAccess(companyId)` checks both `organization_members` and `company_members`.
- **Cross-Tenant Guards:** `requirePermission()` verifies `company.organizationId === scope.organizationId` before checking permissions.
