# Purchase Calculation Engine (Phase 8)

## Single Authoritative Engine
Phase 8 directly reuses `calculateDocumentTotals()`, `calculateDueDate()`, and `classifyAgingBucket()` from `src/server/sales/calculations.ts` rather than creating a second inconsistent engine.

## Capabilities
- Exact `decimal.js` arithmetic (`NUMERIC(19, 4)` persistence, `ROUND_HALF_UP`).
- Line-level and bill-level `PERCENT` and `FIXED` discounts.
- `EXCLUSIVE`, `INCLUSIVE`, and `EXEMPT` tax treatments.
- Strict rejection of zero/negative quantities, negative unit prices, and >100% discounts.
- Balanced GL journal builders: `buildBillJournalLines()`, `buildSupplierCreditNoteJournalLines()`, `buildCustomerReceiptJournalLines()`, and `buildSupplierPaymentJournalLines()`.
