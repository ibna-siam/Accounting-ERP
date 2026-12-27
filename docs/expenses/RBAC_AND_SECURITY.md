# Expense Management RBAC & Security

## 1. Registered Permissions (21 `expenses.*` Keys)

Added to `src/server/rbac/permissions.ts`:
- `expenses.view`, `expenses.profiles.manage`, `expenses.categories.manage`, `expenses.policies.manage`
- `expenses.claims.view_own`, `expenses.claims.view_all`, `expenses.claims.create`, `expenses.claims.edit`, `expenses.claims.submit`, `expenses.claims.withdraw`, `expenses.claims.approve`, `expenses.claims.reject`, `expenses.claims.post`
- `expenses.advances.manage`, `expenses.advances.approve`, `expenses.advances.disburse`, `expenses.advances.settle`
- `expenses.reimbursements.process`, `expenses.reimbursements.reverse`
- `expenses.reports.view`, `expenses.reports.export`

## 2. Security Controls

- **Employee Access Isolation:** `requireExpenseCompanyContext()` + `canViewAll` checks ensure employees with only `expenses.claims.view_own` can never list, inspect, attach receipts to, or download receipts for another employee's claim.
- **Separation of Duties:** Claimants cannot approve or reject their own claims or cash advances (`allowSelfApproval: false`).
- **Sensitive Data Masking:** Reimbursement bank account numbers are masked (`******7890`).
- **Idempotency & Row Locking:** Unique idempotency indexes and `FOR UPDATE` row locks prevent duplicate postings, disbursements, and overpayments.
