# Reversal & Adjustment Workflow

- **Reversals (`AccountingPostingService.reverseJournal`):**
  - Requires `journal_entries.reverse` permission, `reversalDate`, `reversalReason`, and `idempotencyKey`.
  - Prevents duplicate reversals (`status === 'REVERSED'`).
  - Creates a mirror `POSTED` `REVERSAL` entry swapping every debit into a credit and vice-versa, and sets `reversedByJournalEntryId` on the original entry (the only transition permitted by `trg_journal_entries_immutable`).
- **Opening Balances (`postOpeningBalances`):** Posts a balanced `OPENING_BALANCE` journal and sets `accounting_settings.opening_balance_posted = true` to prevent duplicate opening postings.
