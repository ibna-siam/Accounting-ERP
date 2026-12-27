# Phase 12: Budget Control Engine

**Source Files:** `src/server/budgets/control-service.ts`, `src/server/purchases/bills-service.ts`

---

## 1. Control Policies & Thresholds

Configured per company in `budget_settings`:

| Setting | Default | Behavior |
| --- | --- | --- |
| `control_mode` | `WARNING` | `INFORMATIONAL` (log/display only), `WARNING` (allow with warning status), `CRITICAL` (elevated warning), `BLOCKING` (reject posting if over budget unless authorized override is supplied) |
| `warning_threshold_pct` | `80.00%` | Utilization threshold triggering `WARNING` alert level |
| `critical_threshold_pct` | `95.00%` | Utilization threshold triggering `CRITICAL` alert level |
| `enforce_period_control` | `true` | Evaluates spend against the transaction's specific `YYYY-MM` period; when `false`, evaluates against the full fiscal year budget for that account |

---

## 2. Evaluation Formula

For each candidate expense line `(accountId, transactionDate, amount)`:
1. Locate the company's latest `PUBLISHED` budget covering `transactionDate` (preferring `ORIGINAL` / `REVISED` operational budgets over scenarios).
2. Sum `budget_lines.amount` for `(budgetId, accountId, periodKey)` (or across all periods in that budget if `enforce_period_control === false`).
3. Query posted General Ledger actuals (`journal_entries.status IN ('POSTED', 'REVERSED')`) for that `companyId`, `accountId`, and date range (`SUM(debit) - SUM(credit)`).
4. Compute:
   - `projectedAmount = actualAmount + transactionAmount`
   - `exceededAmount = max(0, projectedAmount - budgetedAmount)`
   - `utilizationPercent = (projectedAmount / budgetedAmount) * 100` (when `budgetedAmount > 0`)
5. Determine alert status:
   - `EXCEEDED` if `projectedAmount > budgetedAmount`
   - `CRITICAL` if `utilizationPercent >= criticalThresholdPct`
   - `WARNING` if `utilizationPercent >= warningThresholdPct`
   - `OK` otherwise

---

## 3. Operational Integration: Supplier Bill Issuance

Inside `issueSupplierBill()` (`src/server/purchases/bills-service.ts`), **prior to posting the journal entry through `AccountingPostingService`**:
- Expense lines on the bill are grouped by `(expenseAccountId, periodKey)` and evaluated by `evaluateBudgetControlForLines()`.
- If `controlMode === 'BLOCKING'` and any line is `EXCEEDED`:
  - If the caller lacks `budgets.control.override` permission or did not provide a valid `budgetOverrideReason` (min 3 chars), issuance is **blocked** with `BusinessRuleError` (HTTP `422`) detailing the breached account, period, budgeted amount, actuals, and excess amount.
  - If the caller holds `budgets.control.override` and supplies `budgetOverrideReason`, issuance proceeds and writes an immutable `budget_control_overrides` row plus an `audit_logs` entry (`budget.control_overridden`) atomically.
- Exposed via `POST /api/purchases/bills/[id]` (`action: "issue"`, optional `budgetOverrideReason`).
