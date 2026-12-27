# Accounts Receivable (Phase 7)

## Implementation
- **Service:** `src/server/sales/ar-service.ts` (`getAccountsReceivableSummary`).
- **API:** `GET /api/sales/ar?organizationId=...&companyId=...&asOfDate=YYYY-MM-DD` (`accounts_receivable.view`).
- **UI:** `src/app/sales/accounts-receivable/page.tsx`.

## Capabilities
- **Open Invoices & Customer Summaries:** Aggregates `ISSUED` and `PARTIALLY_PAID` invoices with positive `outstandingBalance`.
- **Aging Buckets:** Deterministic classification via `classifyAgingBucket(dueDate, asOfDate)`:
  - `CURRENT` ($\le 0$ days overdue)
  - `DAYS_1_30` ($1\text{--}30$ days overdue)
  - `DAYS_31_60` ($31\text{--}60$ days overdue)
  - `DAYS_61_90` ($61\text{--}90$ days overdue)
  - `DAYS_90_PLUS` ($> 90$ days overdue)
- **GL Control-Account Reconciliation:** Compares AR sub-ledger open invoice totals against posted GL activity on `sales_settings.defaultArAccountId`, reporting `variance` and `isReconciled`.

## Phase 8 Payment Boundary
`paymentAllocationEnabled` is explicitly `false`. `amountPaid` remains `0.0000` until Phase 8 implements customer receipts and payment allocations.
