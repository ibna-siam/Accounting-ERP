# Fixed Asset Security & RBAC (Phase 11)

## Registered Permissions (`src/server/rbac/permissions.ts`)
- `fixed_assets.view`, `fixed_assets.create`, `fixed_assets.update`, `fixed_assets.archive`, `fixed_assets.manage`
- `fixed_assets.categories.view`, `fixed_assets.categories.manage`
- `fixed_assets.acquisition.capitalize`
- `fixed_assets.depreciation.view`, `fixed_assets.depreciation.post`, `fixed_assets.depreciation.reverse`
- `fixed_assets.disposal.create`, `fixed_assets.disposal.reverse`
- `fixed_assets.transfer.manage`, `fixed_assets.adjustments.manage`, `fixed_assets.reconcile`

## Controls
- Every Fixed Asset API route enforces `requirePermission()` with explicit `organizationId` + `companyId` validation.
- All COA account links, supplier bill lines, depreciation runs, transfers, and disposals are strictly scoped to `companyId`.
- All state-changing operations emit structured audit events via `recordAuditEvent()`.
