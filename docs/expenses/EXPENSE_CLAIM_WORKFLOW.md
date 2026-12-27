# Expense Claim Workflow

## 1. Supported Lifecycle

`DRAFT → SUBMITTED → MANAGER_REVIEW → FINANCE_REVIEW → APPROVED / PARTIALLY_APPROVED / REJECTED → POSTED → REIMBURSEMENT_PENDING → REIMBURSED → CLOSED`

Controlled withdrawals (`MANAGER_REVIEW` / `SUBMITTED` → `DRAFT`) and cancellations (`DRAFT` / `APPROVED` → `CANCELLED`) are enforced server-side via `ALLOWED_EXPENSE_CLAIM_TRANSITIONS`.

## 2. Core Capabilities

- Sequential company-scoped numbering (`EXP-0001`).
- Multi-line claims supporting `STANDARD`, `MILEAGE`, and `PER_DIEM` lines.
- Exact `decimal.js` arithmetic (`NUMERIC(19,4)`).
- Deterministic duplicate detection across prior non-cancelled claims for the same employee (matching `expense_date`, `total_amount`, and normalized `merchant_name`).
- Draft claims never post to the General Ledger.
- Posted claims cannot be deleted or silently edited; corrections require `reversePostedExpenseClaim` via `AccountingPostingService.reverseJournal` (blocked if reimbursements or advance settlements already exist).
