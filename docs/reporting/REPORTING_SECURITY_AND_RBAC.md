# Reporting Security & RBAC (Phase 10)

## Registered Permissions (`src/server/rbac/permissions.ts`)
- `reports.view`, `reports.trial_balance.view`, `reports.profit_loss.view`, `reports.balance_sheet.view`, `reports.cash_flow.view`
- `reports.general_ledger.view`, `reports.ar.view`, `reports.ap.view`
- `reports.revenue.view`, `reports.expenses.view`, `reports.ratios.view`
- `reports.export`, `reports.pdf.export`, `reports.csv.export`

## Controls
- Every report endpoint enforces `requirePermission()` with explicit `organizationId` + `companyId` validation.
- All database queries filter strictly by `companyId` and `status IN ('POSTED', 'REVERSED')`.
- Export endpoints separately enforce `reports.csv.export` or `reports.pdf.export`.
- Drill-down links to General Ledger enforce `general_ledger.view` independently.
