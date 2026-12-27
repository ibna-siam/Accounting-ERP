# Phase 13: Stock Adjustments, Warehouse Transfers & Stock Counts

**Source Files:** `src/server/inventory/ledger-service.ts`, `src/server/inventory/operations-service.ts`

---

## 1. Stock Adjustments & Write-Offs

- Supported via `POST /api/inventory/movements`:
  - `adjustment_increase` (`ADJUSTMENT_INCREASE`): `Dr Inventory Asset / Cr Inventory Adjustment`
  - `adjustment_decrease` (`ADJUSTMENT_DECREASE`) & `write_off` (`WRITE_OFF`): `Dr Inventory Adjustment / Cr Inventory Asset`
- Every adjustment requires `itemId`, `warehouseId`, `quantity`, `transactionDate`, and `idempotencyKey`, and posts through `AccountingPostingService`.
- Outbound adjustments and write-offs are checked against Phase 12 Budget Controls (`evaluateBudgetControlForLines`).

---

## 2. Value-Preserving Warehouse Transfers

- Two-step workflow: `IN_TRANSIT` (`initiateWarehouseTransfer`) → `COMPLETED` (`completeWarehouseTransfer`).
- Prevents same-warehouse, inactive-warehouse, cross-company, or insufficient-stock transfers.
- Issues stock from the source warehouse at FIFO or WAC cost (`TRANSFER_OUT`, `skipJournalPosting: true`) and receives it into the destination warehouse at the exact transferred `unitCost` (`TRANSFER_IN`, `skipJournalPosting: true`), preserving company-wide quantity and valuation with zero artificial revenue, COGS, or profit.

---

## 3. Physical Stock Counts

- Lifecycle: `DRAFT → SUBMITTED → APPROVED → POSTED` (with `REJECTED → DRAFT` loop).
- Enforces separation of duties: the submitter cannot approve their own stock count.
- Posting never overwrites balances directly — it generates traceable `ADJUSTMENT_INCREASE` / `ADJUSTMENT_DECREASE` ledger movements (`sourceType: "STOCK_COUNT"`) and posts GL entries via `AccountingPostingService`.
