# Phase 12: Budget Allocation Rules

**Source File:** `src/server/budgets/calculations.ts`

---

## 1. Supported Deterministic Allocation Methods

All allocation helpers accept a `Decimal`-compatible `annualAmount` (must be `>= 0`) and produce an array of 4-decimal strings whose exact sum equals `annualAmount` to the last `0.0001` unit.

### 1.1 Equal Distribution (`allocateEqual`)
- Splits `annualAmount` evenly across `periodCount` periods: `base = (annualAmount / periodCount)` rounded to 4 decimal places.
- Computes the exact residual: `remainder = annualAmount - (base * periodCount)`.
- Applies `remainder` to the **final period** so `SUM(allocated) === annualAmount` exactly.
- Example: `1000.0000 / 12` → 11 periods of `83.3333` + final period of `83.3337` = `1000.0000`.

### 1.2 Percentage Distribution (`allocateByPercentages`)
- Accepts an array of non-negative percentages (`percentages[]`) matching the period count.
- Validates that `SUM(percentages)` equals `100.00` (within `0.0001` tolerance). Rejects otherwise with `ValidationError`.
- Computes each period's share to 4 decimal places and reconciles any rounding residual onto the final non-zero (or last) period.

### 1.3 Weighted / Seasonal Distribution (`allocateByWeights`)
- Accepts an array of non-negative numeric weights (`weights[]`) with `SUM(weights) > 0`.
- Allocates `annualAmount * (weight_i / totalWeight)` rounded to 4 decimal places.
- Reconciles any rounding residual onto the final non-zero (or last) period so the exact annual total is preserved.

---

## 2. Auditability & Metadata

When an allocation is applied via `allocateBudgetAnnualAmount()`:
- Each resulting `budget_lines` row records `allocation_method` (`EQUAL`, `PERCENTAGE`, or `WEIGHTED`) and `allocation_meta` (e.g., original `annualAmount`, weights/percentages used).
- The parent `budgets.total_budget_amount` is recalculated atomically inside the same database transaction.
- An audit log entry (`budget.lines_allocated`) is recorded.
