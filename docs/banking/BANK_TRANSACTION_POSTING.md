# Bank Transaction Categorization & Posting (Phase 9)

## Purpose
For unmatched statement transactions without an existing receipt, payment, or transfer (such as bank charges, interest received, interest expense, direct debits, or direct credits), authorized users (`bank_transactions.post`) can categorize and post a balanced GL entry via `categorizeAndPostStatementTransaction()` (`src/server/banking/matching-service.ts`).

## Journal Entries (via `AccountingPostingService`)
Built by `buildBankAdjustmentJournalLines()`:
- **Bank Outflow (e.g., Bank Charge, `signedAmount < 0`):** Debit Counterpart Account / Credit Bank Ledger Account.
- **Bank Inflow (e.g., Interest Received, `signedAmount > 0`):** Debit Bank Ledger Account / Credit Counterpart Account.

## Controls
- Requires explicit user review and confirmation (never auto-posted during CSV import).
- Validates counterpart account is active, postable, and belongs to the same company.
- Enforces idempotency (`bank-post-<statementTxId>`), links `linkedJournalEntryId`, records a `NEW_POSTING` match row, and writes an audit event.
