# Customer Receipts & AR Allocations (Phase 8)

## Accounting Posting
Posted via `AccountingPostingService.postJournal()` using `buildCustomerReceiptJournalLines()`:
- **Debit:** Validated postable Cash/Bank Asset Account (`payments.cashBankAccountId`)
- **Credit:** Company's configured AR Control Account (`sales_settings.defaultArAccountId`)

## Allocation & Phase 7 Activation
- **API:** `GET/POST /api/sales/receipts`, `GET /api/sales/receipts/[id]`, `POST /api/sales/receipts/[id]/allocations` (`allocate` | `reverse`).
- **UI:** `src/app/sales/receipts/page.tsx`.
- **Phase 7 Activation:** `paymentAllocationEnabled` in `src/server/sales/ar-service.ts` is now `true`. Invoices transition to `PARTIALLY_PAID` or `PAID` strictly through row-locked `allocatePayment()`, and voiding an invoice with active allocations is blocked in `src/server/sales/invoices-service.ts`.
