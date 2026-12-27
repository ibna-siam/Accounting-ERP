# Phase 15: Inventory Ledger Integration

**Source File:** `src/server/sales-orders/fulfillment-service.ts`

- At shipment dispatch (`dispatchShipment`), each `INVENTORY`-tracked order line:
  1. Consumes matching active `stock_reservations` and decrements `inventory_stock_balances.quantity_reserved` under `FOR UPDATE` row lock.
  2. Calls Phase 13's `recordStockIssue({ movementType: "SALES_ISSUE", ... })`, which consumes FIFO cost layers or computes Perpetual Moving Weighted Average cost and posts `Dr COGS / Cr Inventory Asset` exclusively through `AccountingPostingService`.
  3. Links `shipment_lines.inventory_movement_id` for full traceability.
- Non-inventory and service lines never create stock ledger movements or COGS entries.
