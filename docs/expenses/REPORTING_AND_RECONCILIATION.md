# Reporting & Reconciliation

## 1. Reports (`GET /api/expenses/reports`)

Derived directly from operational expense tables, published budgets, and posted General Ledger balances:
- Expense Claim Register & status filtering.
- Employee Expense Summary (claimed, posted, outstanding reimbursement).
- Pending Approvals & Approved Unposted Commitments.
- Expense by Category, Department, and Cost Center.
- Employee Advance Register & Overdue Advance count.
- Recoverable Input Tax on Expenses.
- Published Budget Total reference.
- **Reimbursement Liability vs GL Control Reconciliation** (`isLiabilityReconciled`).
- **Employee Advance Asset vs GL Control Reconciliation** (`isAdvanceReconciled`).

## 2. Exports

- **CSV (`format=csv`, `expenses.reports.export`):** Formula-injection-sanitized RFC-4180 export of expense claims.
- **PDF (`format=pdf&claimId=<uuid>`, `expenses.reports.export`):** `pdf-lib` printable Employee Expense Claim document.
