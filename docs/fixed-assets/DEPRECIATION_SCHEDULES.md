# Depreciation Schedules (Phase 11)

## Reproducible Schedule Generation
`generateDepreciationSchedule()` (`src/server/fixed-assets/depreciation-engine.ts`) deterministically reproduces the full month-by-month depreciation schedule from stored asset parameters (`capitalizedCost`, `residualValue`, `usefulLifeMonths`, `depreciationMethod`, `decliningRatePercent`, `prorationPolicy`, `depreciationStartDate`).

Each row exposes: `periodKey` (`YYYY-MM`), `openingCarryingAmount`, `depreciationExpense`, `accumulatedDepreciation`, `closingCarryingAmount`, and `remainingMonths`. Displayed live on `/fixed-assets/[id]`.
