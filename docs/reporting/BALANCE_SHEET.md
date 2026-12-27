# Balance Sheet (Phase 10)

## Implementation
- **Calculator:** `computeBalanceSheet()` in `src/server/reporting/calculations.ts`.
- **Service / API / UI:** `getBalanceSheetReport()` / `GET /api/reports/balance-sheet` / `/reports/balance-sheet`.

## Accounting Equation & Earnings Separation
- Uses category-canonical balance signs (`ASSET = Debit - Credit`, `LIABILITY/EQUITY = Credit - Debit`) so contra-asset accounts (e.g., Accumulated Depreciation) accurately reduce Total Assets.
- Splits unclosed P&L lines cleanly at `fiscalYearStartDate` (resolved from `accounting_settings.fiscalYearStartMonth`):
  - **Prior Periods Retained Earnings:** Unclosed Income − Expense strictly `< fiscalYearStartDate`.
  - **Current Period Earnings:** Income − Expense for `fiscalYearStartDate <= date <= asOfDate`.
  - Guarantees earnings are **never** double-counted.
- Validates **Assets = Liabilities + Equity** and displays any discrepancy transparently without fabricating adjustments.
