# Management Reports & Live Dashboard Integration (Phase 10)

## Management Analytics (`GET /api/reports/management`, `/reports/management`)
- **Monthly Revenue vs. Expense Trend:** Aggregated from posted GL `INCOME` and `EXPENSE` lines by `YYYY-MM`.
- **Top Customers by Revenue:** Aggregated from issued/paid invoices (`subtotal`).
- **Expense Breakdown:** Account-level COGS, Operating, and Other Expenses.
- **KPIs:** Total Revenue, Total Expenses, Net Profit, Cash & Bank Book Position, Open AR, Open AP.

## Executive Dashboard Live Integration (`GET /api/dashboard/summary`)
`ExecutiveDashboard` (`src/components/dashboard/executive-dashboard.tsx`) preserves the exact approved Phase 2 Soft-Elevated Indigo layout while connecting live to `/api/dashboard/summary` when an authenticated company is active (showing `Posted` badge and real YTD GL metrics, or clearly badged `Illustrative` fixtures in unauthenticated preview mode).
