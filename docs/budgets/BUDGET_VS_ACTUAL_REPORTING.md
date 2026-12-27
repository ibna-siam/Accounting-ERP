# Phase 12: Budget-versus-Actual Reporting

**Source File:** `src/server/budgets/service.ts` (`getBudgetVsActualReport`, `compareBudgets`)

---

## 1. Authoritative Ledger Derivation

- Actuals are queried directly from `journal_lines` joined with `journal_entries` where:
  - `journal_entries.company_id = companyId`
  - `journal_entries.status IN ('POSTED', 'REVERSED')`
  - `journal_entries.transaction_date BETWEEN startDate AND endDate`
- Reversals are naturally netted because reversing entries post offsetting debits/credits with status `POSTED`.
- Draft, rejected, and voided entries are strictly excluded.

---

## 2. Granularity & Grouping

`getBudgetVsActualReport()` supports:
- **Date Range Filtering:** Defaults to the selected budget's `startDate`–`endDate` (supports custom sub-ranges such as monthly, quarterly, or YTD).
- **Period Grouping:**
  - `TOTAL`: Single aggregated row per account across the selected range.
  - `MONTHLY`: Breakdown by `YYYY-MM` period key.
  - `QUARTERLY`: Aggregated into `YYYY-Q1`..`YYYY-Q4` buckets.
- **Category & Account Filtering:** Optional filter by `accountCategory` (`INCOME`, `EXPENSE`, `ASSET`, `LIABILITY`, `EQUITY`) and optional dimension filters (`departmentKey`, `costCenterKey`, `locationKey`).
- **Unbudgeted Actuals Inclusion:** Accounts with posted GL activity in the period but zero budget lines are included in the report with `budgeted = 0.0000` so management never misses unbudgeted spend or revenue.

---

## 3. Summary & Version Comparison

- **BvA Summary KPIs:** Total Budgeted Income, Actual Income, Income Variance; Total Budgeted Expense, Actual Expense, Expense Variance; Budgeted Net Profit vs Actual Net Profit and Net Profit Variance.
- **Version / Scenario Comparison (`compareBudgets`):** Compares any two company budgets side-by-side by account, reporting `baseAmount`, `compareAmount`, `deltaAmount`, and `deltaPercent` (safe `null` when `baseAmount = 0`).
