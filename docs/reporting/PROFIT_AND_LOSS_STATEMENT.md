# Profit & Loss Statement (Phase 10)

## Implementation
- **Calculator:** `computeProfitAndLoss()` in `src/server/reporting/calculations.ts`.
- **Service / API / UI:** `getProfitAndLossReport()` / `GET /api/reports/profit-and-loss` / `/reports/profit-and-loss`.

## Classification & Formula
Derived dynamically from Chart of Accounts `category` (`INCOME`, `EXPENSE`) and `subtype`:
- **Gross Profit** = Total Revenue − Cost of Goods Sold
- **Operating Profit** = Gross Profit − Operating Expenses
- **Net Profit / (Loss)** = Operating Profit + Other Income − Other/Finance Expenses
- Computes deterministic `% of Revenue` for every line item when Total Revenue > 0 and supports optional comparative period date ranges (`compareDateFrom`, `compareDateTo`).
