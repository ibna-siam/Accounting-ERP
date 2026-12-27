# Supplier Bill Lifecycle (Phase 8)

## State Machine
`DRAFT` -> `APPROVED` (optional) -> `ISSUED` -> `PARTIALLY_PAID` -> `PAID` (and `VOID` via reversal)

Enforced server-side by `assertValidBillTransition()` and `derivePaymentStatusFromBalances()` in `src/server/sales/calculations.ts`.

## Rules
- **Drafts:** Never post to the General Ledger and hold `billNumber = NULL`.
- **Duplicate Reference Protection:** `createSupplierBillDraft()` checks for duplicate `supplierInvoiceNumber` for the same `(companyId, supplierId)` across non-void bills, rejecting by default unless `allowDuplicateReference: true` is explicitly acknowledged.
- **Issuance:** Allocates a sequential bill number, freezes `supplierSnapshot` & `billingAddressSnapshot`, and posts atomically via `AccountingPostingService.postJournal()` (Debit Expense/Asset + Debit Input Tax, Credit AP Control Account).
- **Payment Status:** `PARTIALLY_PAID` and `PAID` cannot be set manually; they are derived strictly from `amountPaid` + `creditApplied` via the Payment Allocation Service.
- **Voiding:** Blocked if any `ACTIVE` payment allocations exist; otherwise reverses the posted GL journal via `AccountingPostingService.reverseJournal()`.
