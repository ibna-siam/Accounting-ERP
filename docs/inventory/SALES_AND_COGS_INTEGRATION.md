# Phase 13: Sales, COGS & Customer Returns Integration

---

## 1. Non-Duplicating Revenue and COGS Accounting

- Existing Phase 7 Sales Invoices (`invoices-service.ts`) continue to post Revenue, Tax, and Accounts Receivable without modification.
- For `INVENTORY`-tracked items, dispatching goods via `POST /api/inventory/movements` (`action: "issue"`, `sourceType: "INVOICE"`, `sourceId: invoiceId`) computes exact FIFO or Weighted Average cost and posts via `AccountingPostingService`:
  - **Debit:** Cost of Goods Sold (`cogs_account_id`)
  - **Credit:** Inventory Asset (`inventory_asset_account_id`)
- `SERVICE` and `NON_INVENTORY` items are rejected from stock movements so they never generate COGS or stock ledger rows.
- **Customer Returns:**
  - **Saleable Return (`action: "customer_return"`):** Restores stock and FIFO cost layer, posting `Dr Inventory Asset / Cr COGS`.
  - **Damaged / Unusable Return:** Handled via `WRITE_OFF` (or non-restoring credit note) so unusable goods are never silently returned to saleable stock.
- **Phase 12 Budget Controls:** Outbound expense/COGS/write-off postings invoke `evaluateBudgetControlForLines()` so `BLOCKING` budget limits on expense/write-off accounts are honored.
