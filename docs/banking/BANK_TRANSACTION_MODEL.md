# Bank Transaction Model (Phase 9)

## Separation of Evidence vs. Ledger
- **`bank_statement_transactions`** stores external statement rows (`transactionDate`, `description`, `reference`, `externalTransactionId`, `debitAmount`, `creditAmount`, `signedAmount`, `currencyCode`, `duplicateFingerprint`, `matchingStatus`, `reconciliationStatus`, `linkedJournalEntryId`).
- **`signedAmount`** convention: positive (`> 0`) for bank inflows/deposits/interest received; negative (`< 0`) for bank outflows/withdrawals/fees.
- All monetary columns use `NUMERIC(19, 4)` with `decimal.js` arithmetic.
- Supported matching statuses: `UNMATCHED`, `SUGGESTED`, `MATCHED`, `EXCLUDED`, `NEEDS_REVIEW`.
- Supported reconciliation statuses: `UNRECONCILED`, `RECONCILED`.
