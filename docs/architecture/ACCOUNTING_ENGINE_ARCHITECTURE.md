# Accounting Engine Architecture

**Phase:** Phase 1  
**Date:** 2026-12-06  
**Status:** Authoritative Engine Specification  

---

## 1. Core Mandate & Mandatory Rules

The Accounting Engine (`src/modules/ledger/`) is the **single source of truth** for all posted financial transactions. Operational modules (`sales`, `purchases`, `expenses`, `banking`, `inventory`, `fixed-assets`, `multi-currency`) **never** write directly to `journal_entries` or `journal_lines`; they invoke `AccountingPostingService.post(tx, command)` inside an ACID database transaction.

### The 10 Mandatory Accounting Rules
1. **Zero-Sum Balance:** Every posted `JournalEntry` must satisfy $\sum \text{baseDebitAmount} = \sum \text{baseCreditAmount}$ in the Company's base currency (and $\sum \text{debitAmount} = \sum \text{creditAmount}$ in transaction currency).
2. **Atomic Posting:** Operational document state transition (`DRAFT → POSTED`) and `JournalEntry` creation + `AuditLog` insertion must execute in a single PostgreSQL `db.transaction()`.
3. **Immutability:** Posted `journal_entries` and `journal_lines` are **append-only**. `UPDATE` and `DELETE` are prohibited at the service layer (and reinforced by DB triggers/constraints).
4. **Controlled Reversals & Adjustments:** Corrections to posted transactions must create a linked **Reversing Journal Entry** (`reversesJournalEntryId`) or **Adjusting Journal Entry** (`entryType = 'ADJUSTING'`).
5. **Exact Decimal Precision:** All monetary amounts use PostgreSQL `NUMERIC(19, 4)` (4 decimal places, supporting 2- or 3-decimal currencies plus sub-cent intermediate precision) and `NUMERIC(20, 8)` for exchange rates and unit costs. TypeScript uses a dedicated decimal math library (e.g., `decimal.js` or `big.js`)—never JS `number` floats.
6. **Idempotency:** Every posting command requires an `idempotencyKey` unique per `(companyId, idempotencyKey)` to prevent duplicate postings on network/worker retries.
7. **Complete Audit Trail:** Every posting, reversal, void, and period lock change writes an immutable `audit_logs` record in the same DB transaction.
8. **Ledger-Derived Reporting:** Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, and General Ledger reports query exclusively from posted `journal_lines` (and `payment_allocations` for Cash Basis).
9. **Explicit Posting Rules:** Every operational document type has a deterministic, documented Debit/Credit mapping (see Section 4).
10. **Controlled Period Closing:** Two-tier Lock Dates (`softLockDate` for non-admins, `hardLockDate` for all users) gate all postings and reversals by `postingDate`, with audited lock/unlock events.

---

## 2. Chart of Accounts & Account Classifications

| Account Class | Normal Balance | Financial Statement | Year-End Closing |
| :--- | :--- | :--- | :--- |
| `ASSET` | `DEBIT` | Balance Sheet | Permanent (carries forward) |
| `CONTRA_ASSET` | `CREDIT` | Balance Sheet | Permanent (carries forward) |
| `LIABILITY` | `CREDIT` | Balance Sheet | Permanent (carries forward) |
| `EQUITY` | `CREDIT` | Balance Sheet | Permanent (carries forward) |
| `CONTRA_EQUITY` | `DEBIT` | Balance Sheet | Closed to Retained Earnings |
| `REVENUE` | `CREDIT` | Profit & Loss | Temporary (closed to Retained Earnings) |
| `COGS` | `DEBIT` | Profit & Loss | Temporary (closed to Retained Earnings) |
| `EXPENSE` | `DEBIT` | Profit & Loss | Temporary (closed to Retained Earnings) |

### System Control Accounts (`isSystemControl = true`)
- `ACCOUNTS_RECEIVABLE`, `ACCOUNTS_PAYABLE`, `UNDEPOSITED_FUNDS`, `INVENTORY_ASSET`, `TAX_PAYABLE`, `RETAINED_EARNINGS`, `HISTORICAL_ADJUSTMENT`, `REALIZED_FX_GAIN_LOSS`, `UNREALIZED_FX_GAIN_LOSS`, `ROUNDING`.
- **Guardrail:** `ManualJournalService` rejects any line targeting an account with `isSystemControl = true` (except `OpeningBalanceService` during initial conversion balance setup).

---

## 3. Transaction Lifecycle: Operational Document → GL → Reports

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create Document
    DRAFT --> AWAITING_APPROVAL: Submit (if workflow rule requires)
    DRAFT --> POSTED: Approve & Post (Atomic Tx)
    AWAITING_APPROVAL --> POSTED: Approver Approves (Atomic Tx)
    POSTED --> PARTIALLY_PAID: Partial Payment Applied
    POSTED --> PAID: Full Payment / Credit Applied
    PARTIALLY_PAID --> PAID: Remaining Payment Applied
    POSTED --> VOIDED: Void (Creates Reversing Journal Entry)
    VOIDED --> [*]
    PAID --> [*]
```

1. **Draft / Awaiting Approval:** Stored in operational tables (`invoices`, `bills`, etc.) with `journalEntryId = NULL`. Zero GL impact.
2. **Post (`AccountingPostingService.post`):**
   - Acquire tenant/document lock; check `idempotencyKey`.
   - Validate `PeriodLockService.assertDateOpen(companyId, postingDate, actorRole)`.
   - Validate all `accountId`s belong to `companyId` and are `ACTIVE`.
   - Compute `baseDebitAmount` / `baseCreditAmount` using `exchangeRate`, verify exact balance ($\sum \text{baseDebit} = \sum \text{baseCredit}$).
   - Insert `journal_entries` (`status = 'POSTED'`) and `journal_lines`.
   - Update operational document (`status = 'POSTED'`, `journalEntryId = entry.id`).
   - Insert `audit_logs`.
3. **Reversal / Void:**
   - Check period lock for `reversalDate` (defaults to original `postingDate` if open, or current open date if original period is soft/hard locked).
   - Insert mirror `journal_entries` (`reversesJournalEntryId = original.id`) swapping Debits and Credits.
   - Mark original `journal_entries.reversedByJournalEntryId` (metadata pointer only; lines remain untouched).
4. **Auto-Reversing Journals:**
   - Manual journal specifies `autoReverseDate`.
   - On posting, insert a `reversal_schedules` row; BullMQ daily job executes the reversal on `autoReverseDate`.

---

## 4. Accrual vs. Cash Basis & Financial Statement Generation

- **Accrual Basis (Native):** Queries `journal_lines` where `journal_entries.status = 'POSTED'` and `postingDate` is within range.
- **Cash Basis (Runtime Projection):**
  - Excludes unpaid `Invoice` and `Bill` postings.
  - Includes `CustomerPayment` / `BillPayment` allocations pro-rated across each invoice/bill's revenue, expense, and tax lines, plus direct `Expense` / `SpendMoney` / `ReceiveMoney` and manual cash journals.
- **Dynamic Retained Earnings:**
  - For Balance Sheet as of $T$, **Current Year Earnings** = $\sum (\text{Revenue} - \text{COGS} - \text{Expense})$ from `fiscalYearStart(T)` to $T$.
  - **Retained Earnings** = `Retained Earnings` account balance + $\sum (\text{Revenue} - \text{COGS} - \text{Expense})$ for all dates `< fiscalYearStart(T)`.
