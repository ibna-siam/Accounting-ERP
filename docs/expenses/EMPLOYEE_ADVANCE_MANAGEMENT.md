# Employee Advance Management

## 1. Supported Lifecycle

`DRAFT → SUBMITTED → APPROVED → DISBURSEMENT_PENDING → DISBURSED → PARTIALLY_SETTLED → SETTLED`

Also supports `REJECTED`, `CANCELLED` (before disbursement), and `REVERSED`.

## 2. Controls & Accounting Rules

- Advances are **Balance Sheet Assets** (`Dr Employee Advance Asset / Cr Cash-Bank`), never expenses prior to settlement.
- Separation of duties blocks employees from approving/rejecting their own advance requests.
- Duplicate disbursement is blocked via idempotency keys and `journalEntryId` / status checks.
- Partial and full settlements (`CLAIM_SETTLEMENT`) require posted claims belonging to the **same employee** and cannot exceed either the advance `outstandingBalance` or the claim `reimbursableBalance`.
- Unused cash returns (`CASH_RETURN`) debit the selected Cash/Bank account and credit the Employee Advance Asset account.
- Overdue advance tracking flags disbursed/partially settled advances where `expected_settlement_date < today`.
