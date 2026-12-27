# Phase 13: Inventory Reporting

**Source File:** `src/server/inventory/reporting-service.ts`

---

## 1. Implemented Reports

1. **Inventory Summary (`type=summary`):** Unique tracked items, total catalog items, active warehouses, total valuation, low-stock count, out-of-stock count, valuation by warehouse, and recent movements.
2. **Stock on Hand (`type=stock_on_hand`):** On-hand, reserved, available quantity, average unit cost, total value, and reorder flag by item and warehouse.
3. **Inventory Valuation (`type=valuation`):** Perpetual valuation with full `OPEN` FIFO cost-layer breakdown for FIFO items and moving average cost for WAC items.
4. **Stock Movement Ledger (`/api/inventory/movements`):** Filterable by item, warehouse, and date range (paginated up to 500 rows).
5. **Inventory Aging (`type=aging`):** Defensible receipt-layer age buckets (`0–30`, `31–60`, `61–90`, `90+` days) computed strictly from open `inventory_cost_layers.receipt_date` without fabricated dates.
6. **Reorder Report (`type=reorder`):** Active tracked items at or below `reorder_threshold`, showing available quantity, suggested reorder quantity, and preferred supplier.
7. **Inventory-to-GL Reconciliation (`type=reconciliation`):** Subledger vs posted GL Inventory Asset accounts.
8. **COGS Report (`type=cogs`):** All `SALES_ISSUE` movements with item, quantity sold, costing method, unit cost, total COGS, and linked `journal_entry_id`.
9. **CSV Exports (`/api/inventory/export`):** `stock_on_hand`, `movements`, and `cogs` with spreadsheet formula-injection sanitization.
