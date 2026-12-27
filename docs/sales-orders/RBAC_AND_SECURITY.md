# Phase 15: RBAC & Security

**Permission Catalog:** `src/server/rbac/permissions.ts`

## Registered Permissions (14 Total)
`sales_orders.view`, `sales_orders.create`, `sales_orders.submit`, `sales_orders.approve`, `sales_orders.confirm`, `sales_orders.amend`, `sales_orders.cancel`, `sales_orders.reservations.manage`, `sales_orders.picking.manage`, `sales_orders.packing.manage`, `sales_orders.shipments.dispatch`, `sales_orders.shipments.deliver`, `sales_orders.invoice.generate`, `sales_orders.reports.view`.

## Security Controls
- Server-side `requirePermission(...)` on all routes.
- Separation of duties on Sales Order approval (`allow_self_approval = false`).
- Strict company ownership validation for customers, warehouses, estimates, items, and orders.
- Idempotency keys on stock reservations and shipment dispatches.
- Immutable `audit_logs` emitted for all lifecycle, reservation, dispatch, delivery, and amendment events.
