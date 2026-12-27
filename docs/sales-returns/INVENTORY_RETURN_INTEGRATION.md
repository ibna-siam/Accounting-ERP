# Phase 16: Inventory Return & COGS Integration

**Source File:** `src/server/sales-returns/returns-service.ts` (`recordReturnInspection`)

- **Approved `RESTOCK` Disposition:** Calls Phase 13 `recordStockReceipt({ movementType: "CUSTOMER_RETURN", sourceType: "CREDIT_NOTE", ... })`, which restores warehouse `quantity_on_hand`, creates a FIFO cost layer / updates Perpetual WAC, and posts `Dr Inventory Asset / Cr COGS` exclusively through `AccountingPostingService`.
- **Non-Saleable Dispositions (`QUARANTINE`, `REPAIR`, `DAMAGED`, `WRITE_OFF`):** Recorded in `return_inspections` and `customer_return_lines` without restoring saleable warehouse stock (keeping original shipment COGS expensed without double-deducting existing warehouse inventory).
