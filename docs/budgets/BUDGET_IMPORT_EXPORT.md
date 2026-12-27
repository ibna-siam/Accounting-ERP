# Phase 12: Budget CSV Import & Export

**Source Files:** `src/server/budgets/calculations.ts`, `src/server/budgets/service.ts`, `src/app/api/budgets/export/route.ts`

---

## 1. CSV Import Format

Supported headers (case-insensitive, flexible aliases):
- Required: `account_code` (or `accountCode`), `period_key` (or `period`, `YYYY-MM`), `amount`
- Optional: `department_key` (`department`), `cost_center_key` (`costCenter`), `location_key` (`location`), `description`, `notes`

### Validation Rules
1. Only permitted on `DRAFT` or `REJECTED` budgets.
2. Every `account_code` must resolve to an active, postable account belonging to the same `company_id`.
3. Every `period_key` must match `YYYY-MM` and fall within the budget's fiscal period range.
4. Every `amount` must be a valid non-negative decimal (`>= 0`).
5. Duplicate `(account_code, period_key, department_key, cost_center_key, location_key)` rows within the same CSV payload are rejected with explicit row numbers so no silent overwrite occurs.
6. All validated rows are upserted atomically inside a single database transaction, and `budgets.total_budget_amount` is recalculated.

---

## 2. CSV Export Formats

`GET /api/budgets/export?organizationId=&companyId=&budgetId=&type=lines|variance`

- **`type=lines`:** Exports `account_code, account_name, account_category, period_key, department_key, cost_center_key, location_key, amount, allocation_method, description`.
- **`type=variance`:** Exports ledger-derived Budget-vs-Actual rows (`account_code, account_name, account_category, period_key, budgeted_amount, actual_amount, variance_amount, variance_percent, utilization_percent, favorable`).
- **Formula Injection Protection:** All string cells starting with `=`, `+`, `-`, or `@` are prefixed with a single quote (`'`) before RFC-4180 quoting.
