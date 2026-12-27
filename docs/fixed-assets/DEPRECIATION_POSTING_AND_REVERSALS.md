# Depreciation Posting & Reversals (Phase 11)

## Implementation (`src/server/fixed-assets/depreciation-run-service.ts`, `/api/fixed-assets/depreciation/runs`, `/fixed-assets/depreciation`)
- **Preview (`action: "preview"`):** Computes eligible undepreciated `ACTIVE` assets for `(periodYear, periodMonth)` without mutating state.
- **Atomic Posting (`action: "post"`):** Groups entries by `depreciationExpenseAccountId` (Debit) and `accumulatedDepreciationAccountId` (Credit), posts a single balanced journal via `AccountingPostingService.postJournal()`, records `depreciation_runs` + `depreciation_run_items`, updates `fixed_assets.accumulatedDepreciation` / `netBookValue`, and transitions fully depreciated assets to `FULLY_DEPRECIATED`.
- **Duplicate Period Protection:** Excludes assets that already have a `POSTED` `depreciation_run_items` row for `periodKey`.
- **Reversal (`action: "reverse"`):** Reverses the posted GL journal via `AccountingPostingService.reverseJournal()` and atomically restores asset accumulated depreciation, NBV, and `ACTIVE` status.
