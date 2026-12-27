# Phase 16: Return Goods Receipt

**Source File:** `src/server/sales-returns/returns-service.ts` (`postReturnGoodsReceipt`)

- Generates sequential `RRN-` receipts against `APPROVED` / `AWAITING_RECEIPT` / `PARTIALLY_RECEIVED` RMAs.
- Supports partial and multiple receipts, tracking `received_quantity`, `damaged_on_arrival_quantity`, and `missing_quantity`.
- Enforces `(company_id, idempotency_key)` uniqueness and blocks receiving more than `requested_quantity`.
- **Critical Staging Rule:** Return receipts do **not** increment `inventory_stock_balances` — returned goods remain out of saleable stock until inspected.
