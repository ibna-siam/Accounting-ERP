# Shared Payment & Allocation Architecture (Phase 8)

## Unified Model
Rather than building incompatible AR and AP payment subsystems, Phase 8 introduces a single shared payment and allocation foundation (`src/lib/db/schema/payments.ts` + `src/server/payments/service.ts`):
- **`payments`:** Supports both `direction = "CUSTOMER_RECEIPT"` (AR) and `direction = "SUPPLIER_PAYMENT"` (AP), storing `cashBankAccountId`, `paymentMethod`, `amount`, `allocatedAmount`, `unallocatedAmount`, `journalEntryId`, and `idempotencyKey`.
- **`payment_allocations`:** Links a payment to one or more `INVOICE` or `SUPPLIER_BILL` targets with `allocatedAmount`, `status` (`ACTIVE` | `REVERSED`), reversal metadata, and `idempotencyKey`.

## Single GL Posting Principle
- Recording a payment posts **one** balanced journal entry via `AccountingPostingService.postJournal()`.
- Allocating or reversing allocations adjusts document `amountPaid`, `outstandingBalance`, and derived status (`ISSUED`, `PARTIALLY_PAID`, `PAID`) atomically using `SELECT ... FOR UPDATE` row locks **without** generating duplicate GL postings.
