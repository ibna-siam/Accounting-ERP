# AP Aging & Control-Account Reconciliation (Phase 8)

## Aging Buckets
Calculated deterministically via `classifyAgingBucket(dueDate, asOfDate)` using `outstandingBalance` after valid payment and supplier credit allocations:
- `CURRENT` ($\le 0$ days overdue)
- `DAYS_1_30` ($1\text{--}30$ days overdue)
- `DAYS_31_60` ($31\text{--}60$ days overdue)
- `DAYS_61_90` ($61\text{--}90$ days overdue)
- `DAYS_90_PLUS` ($> 90$ days overdue)

## GL Control-Account Reconciliation
`getAccountsPayableSummary()` compares:
- **Sub-ledger Total:** Sum of `outstandingBalance` across all open (`ISSUED`, `PARTIALLY_PAID`) supplier bills.
- **General Ledger AP Balance:** Sum of `creditAmount - debitAmount` (Liability normal balance) on `purchase_settings.defaultApAccountId` across `POSTED` and `REVERSED` journal entries.
- **Variance & Status:** Reports `variance = subLedgerTotal - generalLedgerBalance` and `isReconciled` transparently without hiding discrepancies.
