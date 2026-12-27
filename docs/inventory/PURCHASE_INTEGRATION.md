# Phase 13: Purchase & Supplier Integration

---

## 1. Separation of Supplier Bills and Physical Receipts

- A Supplier Bill (`supplier_bills`) records accounts payable liability; it is **not** automatically assumed to be proof of physical warehouse receipt.
- Valued stock receipts are recorded via `POST /api/inventory/movements` (`action: "receipt"`, optional `sourceType: "SUPPLIER_BILL"`, `sourceId: billId`, `referenceNumber`) which posts:
  - **Debit:** Inventory Asset Account
  - **Credit:** Specified Offset Account (e.g., AP / Clearing / Purchase Offset)
- If a bill has already posted directly to the Inventory Asset account, callers may pass `skipJournalPosting: true` on the physical receipt to prevent duplicate GL postings while still establishing FIFO cost layers and warehouse quantities.
- **Supplier Returns (`action: "supplier_return"`):** Reduces stock using the item's costing method (`FIFO` or `WEIGHTED_AVERAGE`), links to `SUPPLIER_CREDIT_NOTE`, and reverses inventory asset value via `AccountingPostingService`.
- **Deferred Scope:** Goods-Received-Not-Invoiced (GRNI) accrual clearing and Purchase Order Management are explicitly deferred to a future procurement phase.
