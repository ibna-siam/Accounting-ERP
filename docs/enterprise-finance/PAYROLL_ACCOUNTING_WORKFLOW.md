# Payroll Accounting Workflow

- **Lifecycle:** `DRAFT → CALCULATED → APPROVED → FINALIZED → PAID` (with `CANCELLED` and `REVERSED`).
- **Separation of Duties:** Creator cannot approve their own payroll run (`allowSelfApproval: false`).
- **Finalization GL Entry (`AccountingPostingService`):**
  - `Dr` Salary Expense = `totalGross`
  - `Cr` Salary Payable = `totalNetPay + totalDeductions`
  - `Cr` Tax Payable = `totalTaxWithheld` (if > 0)
  - Optional `Dr` Employer Contribution Expense / `Cr` Employer Contribution Payable
- **Payment GL Entry:** `Dr` Salary Payable / `Cr` Cash-Bank.
- **Reversal:** Controlled reversal via `AccountingPostingService.reverseJournal`.
