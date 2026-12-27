# Phase 13: Inventory Security & RBAC

**Permission Catalog:** `src/server/rbac/permissions.ts`

---

## 1. Registered Permissions (21 Total)

`inventory.view`, `inventory.create`, `inventory.update`, `inventory.archive`, `inventory.settings.manage`, `inventory.categories.manage`, `inventory.units.manage`, `inventory.warehouses.view`, `inventory.warehouses.manage`, `inventory.receipts.post`, `inventory.issues.post`, `inventory.adjustments.post`, `inventory.transfers.create`, `inventory.transfers.approve`, `inventory.counts.create`, `inventory.counts.approve`, `inventory.opening_balances.manage`, `inventory.returns.manage`, `inventory.reports.view`, `inventory.reconciliation.view`, `inventory.export`.

---

## 2. Multi-Tenant & Accounting Controls

- Every route validates `organizationId` + `companyId` via `requirePermission(...)`.
- All items, warehouses, units, categories, suppliers, and COA accounts are verified to belong to the active `company_id`.
- COA account mappings enforce exact category compatibility (`ASSET`, `EXPENSE`, `INCOME`, `EQUITY`) and reject inactive or non-postable summary accounts.
- Stock count approval enforces separation of duties (`submittedByUserId !== approvedByUserId`).
- All sensitive inventory operations emit structured `audit_logs` records.
