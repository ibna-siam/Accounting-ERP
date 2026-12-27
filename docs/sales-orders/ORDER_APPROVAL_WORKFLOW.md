# Phase 15: Order Approval Workflow

**Source File:** `src/server/sales-orders/orders-service.ts`

- Company-configurable `require_order_approval` and `allow_self_approval` (default `false`).
- Separation of duties blocks creators/submitters from approving their own Sales Orders.
- On `confirm`, if `auto_reserve_on_confirm` is enabled and a warehouse is assigned, available warehouse stock is atomically reserved (supporting partial reservations with shortage reporting).
