# Supplier Payments & AP Allocations (Phase 8)

## Accounting Posting
Posted via `AccountingPostingService.postJournal()` using `buildSupplierPaymentJournalLines()`:
- **Debit:** Company's configured AP Control Account (`purchase_settings.defaultApAccountId`)
- **Credit:** Validated postable Cash/Bank Asset Account (`payments.cashBankAccountId`)

## Allocation & Reversal
- **API:** `GET/POST /api/purchases/payments`, `GET /api/purchases/payments/[id]`, `POST /api/purchases/payments/[id]/allocations` (`allocate` | `reverse`).
- **UI:** `src/app/purchases/payments/page.tsx`.
- Enforces same company, same supplier, same currency, positive allocation $\le$ unallocated payment balance and $\le$ bill outstanding balance, with `FOR UPDATE` row locks preventing concurrent overpayment.
- Allocation reversal (`reversePaymentAllocation`) restores both the payment's `unallocatedAmount` and the bill's `amountPaid`, `outstandingBalance`, and derived status with full audit logging.
