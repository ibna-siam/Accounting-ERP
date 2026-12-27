# Phase 13: Stock Ledger Design

**Source File:** `src/server/inventory/ledger-service.ts`

---

## 1. Immutability & Concurrency Guarantees

- Every stock movement is written as an append-only row in `inventory_movements` with a unique `(company_id, idempotency_key)` constraint to prevent duplicate postings.
- Posted movements are never silently edited or deleted. Corrections require `reverseStockMovement()`, which creates an offsetting `REVERSAL` movement referencing `related_movement_id` and reverses any linked GL journal via `AccountingPostingService.reverseJournal()`.
- Concurrent stock updates lock the `(company_id, item_id, warehouse_id)` row in `inventory_stock_balances` with `SELECT ... FOR UPDATE` and (for FIFO) lock open `inventory_cost_layers` in `(receipt_date ASC, created_at ASC)` order.

---

## 2. Movement Types

- **Inbound:** `OPENING_STOCK`, `PURCHASE_RECEIPT`, `CUSTOMER_RETURN`, `ADJUSTMENT_INCREASE`, `TRANSFER_IN`
- **Outbound:** `SALES_ISSUE`, `SUPPLIER_RETURN`, `ADJUSTMENT_DECREASE`, `WRITE_OFF`, `TRANSFER_OUT`
- **Correction:** `REVERSAL`
