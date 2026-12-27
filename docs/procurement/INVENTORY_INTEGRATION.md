# Phase 14: Inventory Integration

**Source Files:** `src/server/procurement/orders-receipts-service.ts`, `src/server/inventory/ledger-service.ts`

- When `postGoodsReceipt()` processes an `INVENTORY`-tracked PO line with `quantityAccepted > 0`, it delegates directly to Phase 13's `recordStockReceipt()` with `movementType: "PURCHASE_RECEIPT"` and `skipJournalPosting: true`.
- This creates immutable `inventory_movements` and `inventory_cost_layers` (FIFO / Perpetual WAC) and updates `inventory_stock_balances` under `FOR UPDATE` row locking without duplicating AP/Inventory GL entries posted by Phase 8 Supplier Bills.
- Rejected/damaged quantities (`quantityRejected`) are recorded on `goods_receipt_lines` for supplier performance reporting without entering saleable stock.
- **Explicit Deferral:** Goods-Received-Not-Invoiced (GRNI) accrual clearing accounts are deferred to a future accounting enhancement so no arbitrary unconfigured clearing accounts are fabricated.
