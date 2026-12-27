# Purchase Security & RBAC (Phase 8)

## Registered Permissions (`src/server/rbac/permissions.ts`)
- **Purchases:** `purchases.view`, `purchases.create`, `purchases.update`, `purchases.approve`, `purchases.issue`, `purchases.void`, `purchases.export`, `purchases.settings.view`, `purchases.settings.manage`
- **Supplier Credit Notes:** `supplier_credit_notes.view`, `supplier_credit_notes.create`, `supplier_credit_notes.approve`, `supplier_credit_notes.issue`, `supplier_credit_notes.void`
- **Accounts Payable:** `accounts_payable.view`, `accounts_payable.reconcile`
- **Payments:** `payments.view`, `payments.create`, `payments.allocate`, `payments.reverse`, `payments.export`, `payments.manage`

## Isolation & Concurrency Controls
- Every API route validates `organizationId` + `companyId` via `requirePermission()`.
- Every DB table enforces non-null `company_id` foreign keys and validates supplier/customer, expense/income, Cash/Bank, and control account ownership against the active company.
- Row-level locking (`FOR UPDATE`) on `payments`, `invoices`, and `supplier_bills` prevents concurrent over-allocation.
- Voiding any invoice or supplier bill with `ACTIVE` payment allocations is blocked at the service layer.
