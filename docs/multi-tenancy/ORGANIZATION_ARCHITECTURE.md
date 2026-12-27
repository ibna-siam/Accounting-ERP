# Organization Architecture

- **Hierarchy:** `Organization → Company → Users & Permissions`.
- **Schema ([tenancy.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/tenancy.ts)):** `organizations` (`id`, `name`, `slug`, `status`, `ownerUserId`, `settings`) and `organization_members` (`organizationId`, `userId`, `orgRole`, `status`).
- **Lifecycle ([service.ts](file:///d:/Project/Accounting%20ERP/src/server/tenancy/service.ts)):** `createOrganization()` atomically creates the org, adds the creator as `OWNER`, seeds system RBAC roles/permissions, assigns `organization_owner`, updates `session.activeOrganizationId`, and logs `organization.created`.
