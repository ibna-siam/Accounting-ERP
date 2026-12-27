# Phase 15: Stock Reservation Engine

**Source Files:** `src/server/sales-orders/engine.ts`, `src/server/sales-orders/fulfillment-service.ts`

- **Availability Formula:** `Available Quantity = On-hand Quantity - Active Reserved Quantity`.
- **Concurrency Safety:** `reserveOrderStock()` locks `inventory_stock_balances` rows with `SELECT ... FOR UPDATE`, computes exact reservable quantity via `computeReservableQuantity()`, enforces `(company_id, idempotency_key)` uniqueness, and updates `inventory_stock_balances.quantity_reserved` + `sales_order_lines.quantity_reserved`.
- **Release & Consumption:** Order cancellation calls `releaseOrderReservations()` atomically; shipment dispatch consumes active reservations before posting the physical `SALES_ISSUE` stock movement.
