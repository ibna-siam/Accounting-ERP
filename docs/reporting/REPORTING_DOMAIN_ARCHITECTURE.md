# Financial Reporting Domain Architecture (Phase 10)

## Overview
Phase 10 establishes a centralized, ledger-derived Financial Reporting and Management Reporting engine (`src/server/reporting/`) with zero additional database migrations required (querying the authoritative 50 live Neon tables directly).

## Layered Separation
1. **Pure Financial Calculation Engine (`src/server/reporting/calculations.ts`):** Stateless, exact `decimal.js` functions for Trial Balance, Profit & Loss, Balance Sheet, Indirect Cash Flow, and Financial Ratios.
2. **Data Retrieval & Orchestration (`src/server/reporting/financial-statements-service.ts`):** Tenant-scoped GL queries (`status IN ('POSTED', 'REVERSED')`, accounting `transactionDate` filtering), fiscal-year boundary resolution (`accounting_settings.fiscalYearStartMonth`), Management Analytics, and live Executive Dashboard summary.
3. **Export Engine (`src/server/reporting/export-service.ts`):** RFC-4180 CSV serialization and `pdf-lib` Financial Statement PDF generation.
4. **REST APIs (`src/app/api/reports/**`, `src/app/api/dashboard/summary`):** 7 RBAC-enforced endpoints.
5. **UI Pages (`src/app/reports/**` + live `ExecutiveDashboard`):** Preserves the approved Phase 2 Soft-Elevated Indigo design system.
