# Phase 14: Goods Receipt Workflow

**Source File:** `src/server/procurement/orders-receipts-service.ts`

- **Eligible POs:** Only `ISSUED` or `PARTIALLY_RECEIVED` POs can receive goods.
- **Partial & Rejected Quantities:** Tracks `quantity_received`, `quantity_accepted`, and `quantity_rejected` (damaged goods are recorded without entering saleable inventory).
- **Over-Delivery Guard:** Blocked by default (`allow_over_delivery = false`) when `previouslyReceived + accepted > quantityOrdered`.
- **Idempotency & Reversal:** Enforces unique `(company_id, idempotency_key)`. `reverseGoodsReceipt()` reverses linked Phase 13 inventory movements via `reverseStockMovement()` and marks the GRN `REVERSED`.
