# Phase 12: Budget Calculation Engine

**Source File:** `src/server/budgets/calculations.ts`

---

## 1. Precision & Arithmetic Standard

- All monetary computations use `decimal.js` (`Decimal`), quantized to **4 decimal places** (`NUMERIC(19, 4)`) with `Decimal.ROUND_HALF_UP`.
- Percentages (variance %, utilization %) are rounded to **2 decimal places** (`0.00`) when defined, and return `null` when the denominator (budgeted amount) is zero so division-by-zero never produces `NaN` or `Infinity`.

---

## 2. Variance Rules by Account Category

Accounting variance directionality differs between revenue/income accounts and expense/cost accounts:

| Account Category | Actual Formula (from Posted GL) | Variance Formula | Favorable Condition |
| --- | --- | --- | --- |
| `INCOME` | `SUM(credit) - SUM(debit)` | `Actual - Budget` | `Actual >= Budget` (`Variance >= 0`) |
| `EXPENSE` | `SUM(debit) - SUM(credit)` | `Budget - Actual` | `Actual <= Budget` (`Variance >= 0`) |
| `ASSET` | `SUM(debit) - SUM(credit)` | `Budget - Actual` | `Actual <= Budget` (`Variance >= 0`) |
| `LIABILITY` / `EQUITY` | `SUM(credit) - SUM(debit)` | `Actual - Budget` | `Actual >= Budget` (`Variance >= 0`) |

### Edge-Case Handling
- **Zero Budget (`Budget = 0`):**
  - Variance amount is still computed accurately (`Actual - 0` or `0 - Actual`).
  - `variancePercent` is `null` and `utilizationPercent` is `null` (displayed as `—` in the UI).
  - For `EXPENSE` accounts with `Budget = 0` and `Actual > 0`, `favorable` is `false` (unbudgeted spend).
- **Zero Actual (`Actual = 0`):**
  - `utilizationPercent = "0.00"`.
  - For `EXPENSE` with `Budget > 0`, `favorable = true` (under budget).
  - For `INCOME` with `Budget > 0`, `favorable = false` (shortfall vs target).

---

## 3. Fiscal Period Generation

`buildFiscalPeriodKeys(startDate, endDate)` generates an ordered list of monthly periods (`YYYY-MM`, `startDate`, `endDate`) spanning the budget's fiscal date range, clamping the first and last month boundaries to the exact budget `startDate` and `endDate`. It rejects inverted date ranges or ranges exceeding 24 periods.
