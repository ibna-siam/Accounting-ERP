# Sales Security & Multi-Tenant Isolation (Phase 7)

## Authorization & RBAC
All 8 Sales REST endpoints enforce server-side authentication and company-scoped RBAC via `requirePermission()` (`src/server/auth/guards.ts`).

### Registered Phase 7 Permissions (`src/server/rbac/permissions.ts`)
- `estimates.view`, `estimates.create`, `estimates.update`, `estimates.send`, `estimates.accept`, `estimates.convert`
- `invoices.view`, `invoices.create`, `invoices.update`, `invoices.manage`, `invoices.issue`, `invoices.void`, `invoices.export`
- `credit_notes.view`, `credit_notes.create`, `credit_notes.issue`
- `accounts_receivable.view`
- `sales_settings.view`, `sales_settings.manage`

## Cross-Tenant Protections
- Every Sales table includes a non-null `company_id` foreign key.
- Customer IDs, income account IDs, AR control account IDs, and tax rate IDs are validated against the active `companyId` inside database transactions.
- Invoice PDF storage keys are prefixed with `organizationId` and `companyId` and served only via short-lived presigned URLs or authorized streaming endpoints.
- All state-changing sales actions record structured audit events via `recordAuditEvent()`.
