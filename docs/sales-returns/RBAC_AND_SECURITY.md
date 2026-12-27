# Phase 16: RBAC & Security

**Permission Catalog:** `src/server/rbac/permissions.ts`

## Registered Permissions (11 Total)
`sales_returns.view`, `sales_returns.create`, `sales_returns.approve`, `sales_returns.receive`, `sales_returns.inspect`, `sales_returns.credit_note.generate`, `sales_returns.refunds.request`, `sales_returns.refunds.approve`, `sales_returns.refunds.process`, `sales_returns.refunds.reverse`, `sales_returns.reports.view`.

## Security Controls
- Server-side `requirePermission(...)` on all routes.
- Separation of duties on both RMA approval and Refund approval.
- Cross-company reference checks on customers, invoices, sales orders, shipments, warehouses, and cash/bank accounts.
- Unique `(company_id, idempotency_key)` enforcement on return receipts, inspections, and refunds.
- Immutable `audit_logs` emitted across all return, disposition, credit note, and refund operations.
