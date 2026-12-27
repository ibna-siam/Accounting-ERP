# Depreciation Methods & Calculations (Phase 11)

## Engine (`src/server/fixed-assets/depreciation-engine.ts`)
Uses exact `decimal.js` arithmetic (`NUMERIC(19, 4)`, `ROUND_HALF_UP`).

## Supported Methods
1. **Straight-Line (`STRAIGHT_LINE`):** `(Capitalized Cost − Residual Value) / Useful Life (Months)`.
2. **Declining Balance (`DECLINING_BALANCE`):** `Opening NBV × (Annual Rate % / 100) / 12`.
3. **Double Declining Balance (`DOUBLE_DECLINING_BALANCE`):** `Opening NBV × (2 / Useful Life Months)`.
4. **Units of Production:** Deferred until usage-quantity capture is added to the PRD.

## Conventions & Protections
- **Residual Floor:** Period depreciation is capped at `Opening NBV − Residual Value` so carrying value never drops below `residualValue`.
- **Proration:** Explicit `prorationPolicy` (`FULL_MONTH` default, or leap-year-aware `EXACT_DAYS` for first-month mid-month starts).
