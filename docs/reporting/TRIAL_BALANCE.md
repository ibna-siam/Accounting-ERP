# Trial Balance (Phase 10)

## Implementation
- **Calculator:** `computeTrialBalance()` in `src/server/reporting/calculations.ts`.
- **Service / API / UI:** `getTrialBalanceReport()` / `GET /api/reports/trial-balance` / `/reports/trial-balance`.

## Structure & Validation
- Computes per-account **Opening Dr/Cr** (strictly `< dateFrom`), **Period Dr/Cr** (`dateFrom <= date <= dateTo`), and **Closing Dr/Cr** (`<= dateTo`).
- Excludes zero-activity accounts for clean presentation.
- Validates $\sum \text{Closing Debits} = \sum \text{Closing Credits}$ and exposes `difference` and `isBalanced` transparently without silent adjustments.
- Every account links directly to `/accounting/general-ledger?accountId=...` for GL drill-down.
