# Phase 12: Budgeting API Reference

All endpoints require an authenticated session, verified organization/company membership, and explicit RBAC permissions. Every response includes `correlationId`.

---

## 1. Budget Collection — `/api/budgets`
- **`GET /api/budgets?organizationId=&companyId=&fiscalYear=&status=&scenario=`**
  - Permission: `budgets.view`
  - Returns `{ budgets, settings, correlationId }`.
- **`POST /api/budgets`**
  - Permission: `budgets.create`
  - Body: `{ organizationId, companyId, name, description?, fiscalYear, startDate, endDate, frequency, budgetType, scenario, currency? }`
  - Creates a `DRAFT` budget with auto-allocated `budget_code` (e.g. `BUD-0001`). Returns HTTP `201`.

---

## 2. Budget Detail & Actions — `/api/budgets/[id]`
- **`GET /api/budgets/[id]?organizationId=&companyId=`**
  - Permission: `budgets.view`
  - Returns `{ budget, lines, periods, accounts, correlationId }`.
- **`POST /api/budgets/[id]`** (Discriminated union on `action`):
  - `upsert_lines` (`budgets.update`): Batch upsert account/period/dimension lines (DRAFT/REJECTED only).
  - `allocate` (`budgets.update`): Distribute an `annualAmount` across budget periods using `EQUAL`, `PERCENTAGE`, or `WEIGHTED`.
  - `submit` (`budgets.submit`): Transition `DRAFT → SUBMITTED`.
  - `approve` (`budgets.approve`): Transition `SUBMITTED → APPROVED` (enforces separation of duties).
  - `reject` (`budgets.approve`): Transition `SUBMITTED/APPROVED → REJECTED` with `reason`.
  - `publish` (`budgets.publish`): Transition `APPROVED → PUBLISHED`.
  - `revise` (`budgets.revise`): Clone `APPROVED/PUBLISHED` budget into a new `DRAFT` version (`version_number + 1`).
  - `archive` (`budgets.archive`): Transition to terminal `ARCHIVED`.
  - `import_csv` (`budgets.import`): Parse and import CSV budget lines into a `DRAFT`/`REJECTED` budget.

---

## 3. Budget-versus-Actual Variance — `/api/budgets/variance`
- **`GET /api/budgets/variance?organizationId=&companyId=&budgetId=&startDate=&endDate=&groupBy=&accountCategory=`**
  - Permission: `budgets.report.view`
  - Returns ledger-derived `{ budget, dateRange, groupBy, summary, rows, correlationId }`.

---

## 4. Budget Comparison — `/api/budgets/compare`
- **`GET /api/budgets/compare?organizationId=&companyId=&baseBudgetId=&compareBudgetId=`**
  - Permission: `budgets.report.view`
  - Returns side-by-side account deltas between two budgets/scenarios.

---

## 5. Budget Controls & Settings — `/api/budgets/controls`
- **`GET /api/budgets/controls?organizationId=&companyId=`**
  - Permission: `budgets.view`
  - Returns `{ settings, overrides, correlationId }`.
- **`POST /api/budgets/controls`**
  - Permission: `budgets.settings.manage`
  - Updates company budget thresholds, control mode (`INFORMATIONAL` / `WARNING` / `CRITICAL` / `BLOCKING`), approval rules, separation of duties, and numbering prefix.

---

## 6. CSV Export — `/api/budgets/export`
- **`GET /api/budgets/export?organizationId=&companyId=&budgetId=&type=lines|variance`**
  - Permission: `budgets.export`
  - Streams `text/csv` attachment with formula-injection sanitization.

---

## 7. Supplier Bill Override Integration — `/api/purchases/bills/[id]`
- **`POST /api/purchases/bills/[id]`** (`action: "issue"`):
  - Accepts optional `budgetOverrideReason` (3–500 chars).
  - Evaluates `ctx.permissions.has("budgets.control.override")` server-side and passes both into `issueSupplierBill()`.
