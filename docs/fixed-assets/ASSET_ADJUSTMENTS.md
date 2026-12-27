# Asset Adjustments (Prospective Estimate Changes) (Phase 11)

## Implementation (`adjustAssetDepreciationConfig()` in `src/server/fixed-assets/assets-service.ts`)
- Authorized users (`fixed_assets.adjustments.manage`) can adjust `usefulLifeMonths`, `residualValue`, or `depreciationMethod` on `ACTIVE` assets with an `effectiveDate` and mandatory `reason`.
- Stores `previousConfig` and `newConfig` snapshots in `asset_adjustments` and logs a `fixed_asset.estimate_adjusted` audit event.
- **Accounting Basis:** Treated strictly as a prospective change in accounting estimate—historical posted depreciation entries are never rewritten.
- **Revaluation & Impairment:** Deferred pending formal company accounting policy approval.
