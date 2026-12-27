# Reimbursement Management

## 1. Processing Reimbursements

`processExpenseReimbursement()` supports:
- Full reimbursement of a single posted claim.
- Partial reimbursement leaving a remaining `reimbursableBalance`.
- Batch multi-claim payments for a single employee in one balanced GL entry (`Dr Employee Reimbursement Liability / Cr Cash-Bank`).

## 2. Concurrency & Integrity Controls

- Only `POSTED` or `REIMBURSEMENT_PENDING` claims can be reimbursed.
- Row-level locking (`FOR UPDATE`) inside `withTransaction` prevents concurrent overpayments.
- Unique `(company_id, idempotency_key)` index prevents duplicate disbursements.
- Controlled reversal (`reverseExpenseReimbursement`) reverses the linked GL journal via `AccountingPostingService.reverseJournal`, marks allocations `REVERSED`, and restores each claim's `reimbursableBalance`.
