# Banking Security & RBAC (Phase 9)

## Registered Permissions (`src/server/rbac/permissions.ts`)
- **Bank Accounts:** `bank_accounts.view`, `bank_accounts.create`, `bank_accounts.update`, `bank_accounts.archive`, `bank_accounts.manage`
- **Bank Transactions:** `bank_transactions.view`, `bank_transactions.create`, `bank_transactions.update`, `bank_transactions.import`, `bank_transactions.match`, `bank_transactions.unmatch`, `bank_transactions.exclude`, `bank_transactions.post`, `bank_transactions.export`
- **Reconciliation:** `bank_reconciliation.view`, `bank_reconciliation.create`, `bank_reconciliation.complete`, `bank_reconciliation.reopen`
- **Cash Management:** `cash_management.view`, `cash_management.manage`

## Security Controls
- Every Banking & Cash Management API route validates authentication, organization/company membership, and granular permissions via `requirePermission()`.
- Full bank account and routing numbers are masked at write time (`maskAccountNumber()`) and never returned in API responses or audit metadata.
- Cross-company matching, cross-account matching, and duplicate GL line matching are blocked at the service and transaction level (`FOR UPDATE` row locking).
- Reopening a completed reconciliation requires the elevated `bank_reconciliation.reopen` permission and records a mandatory audit reason.
