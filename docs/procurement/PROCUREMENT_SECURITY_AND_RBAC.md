# Phase 14: Procurement Security & RBAC

**Permission Catalog:** `src/server/rbac/permissions.ts`

## Registered Permissions (20 Total)
`procurement.view`, `procurement.requisitions.view`, `procurement.requisitions.create`, `procurement.requisitions.approve`, `procurement.quotations.view`, `procurement.quotations.manage`, `procurement.orders.view`, `procurement.orders.create`, `procurement.orders.approve`, `procurement.orders.approve_elevated`, `procurement.orders.issue`, `procurement.orders.revise`, `procurement.orders.cancel`, `procurement.receipts.view`, `procurement.receipts.post`, `procurement.receipts.reverse`, `procurement.matching.view`, `procurement.matching.resolve`, `procurement.matching.override`, `procurement.reports.view`.

## Key Controls
- Server-side `requirePermission(...)` on every route.
- Separation of duties on requisition approval and PO approval.
- Elevated threshold permission (`procurement.orders.approve_elevated`) for high-value POs.
- Explicit supplier/warehouse/PO company-ownership validation.
- Structured `audit_logs` emitted for all sensitive procurement transitions and overrides.
