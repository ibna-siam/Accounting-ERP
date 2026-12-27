# Financial Integrity Audit

- **Single GL Write Boundary:** Verified `AccountingPostingService` remains the sole writer to `journal_entries` and `journal_lines`.
- **Exact Decimal Arithmetic:** All accounting, tax, inventory, fixed assets, budget, expense, payroll, FX, project, and consolidation calculations use `decimal.js` with `NUMERIC(19,4)` / `NUMERIC(20,8)`.
- **Immutability & Reversals:** PostgreSQL triggers + service guards block mutating/deleting posted entries; corrections use linked reversals.
- **Reconciliations:** AR/AP, Inventory, Fixed Assets, Tax-to-GL, Expense Liability/Advance, and Payroll Payable reconciliations all derive directly from posted GL balances.
- **Consolidation Isolation:** Consolidation queries subsidiary posted GL balances read-only and never mutates subsidiary source ledgers.
- **Status:** **Verified and Passed**.
