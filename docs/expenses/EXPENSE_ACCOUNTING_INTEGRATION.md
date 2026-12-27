# Expense Accounting Integration

## 1. Single GL Write Boundary

All General Ledger postings go exclusively through `AccountingPostingService.postJournal` / `reverseJournal` with atomic idempotency keys.

## 2. Debit / Credit Flows

- **Post Approved Expense Claim (`exp-claim-post-{key}`):**
  - `Dr` Expense GL Account (per line, net of recoverable tax = `approved - recoverableTax`)
  - `Dr` Input Tax Asset Account (if `recoverableTax > 0`, resolved from `tax_codes.input_tax_account_id` or `purchase_settings.default_input_tax_account_id` / jurisdiction fallback)
  - `Cr` Employee Reimbursement Liability Account (`expense_settings.default_reimbursement_liability_account_id`)
- **Disburse Employee Advance (`emp-adv-disb-{key}`):**
  - `Dr` Employee Advance Asset Account (`expense_settings.default_employee_advance_account_id`)
  - `Cr` Cash / Bank Account
- **Settle Advance Against Posted Claim (`emp-adv-settle-{key}`, `CLAIM_SETTLEMENT`):**
  - `Dr` Employee Reimbursement Liability Account
  - `Cr` Employee Advance Asset Account
- **Return Unused Advance Cash (`emp-adv-settle-{key}`, `CASH_RETURN`):**
  - `Dr` Cash / Bank Account
  - `Cr` Employee Advance Asset Account
- **Process Reimbursement Payment (`exp-reimb-post-{key}`):**
  - `Dr` Employee Reimbursement Liability Account
  - `Cr` Cash / Bank Account
