# Budget Control Integration (Phase 12)

## 1. Reused Budget Engine

`claims-service.ts` reuses `evaluateBudgetControlForLines` and `recordBudgetOverride` from `src/server/budgets/control-service.ts`.

- Extended `recordBudgetOverride` `sourceType` union with `"EXPENSE_CLAIM"` without creating any duplicate budget calculation logic.
- **At Approval:** Evaluates net expense debits (excluding recoverable input tax) against `PUBLISHED` company budgets for advisory visibility (`budgetCheck`).
- **At Posting:** Enforces `BLOCKING` mode breaches. Users with `budgets.control.override` must supply a mandatory `budgetOverrideReason`, which is persisted in `budget_control_overrides` and audited.
- **No Double-Counting:** Draft and submitted claims are reported separately from `approvedUnpostedCommitment` and `postedExpenseTotal`. Only posted journals appear in actual GL consumption.
