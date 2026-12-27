# Fixed Asset Reconciliation (Phase 11)

## Implementation (`getFixedAssetReconciliation()`, `GET /api/fixed-assets/reconciliation`, `/fixed-assets/reconciliation`)
Compares live Fixed Asset Register totals (across `ACTIVE` and `FULLY_DEPRECIATED` assets) against live General Ledger posted balances (`status IN ('POSTED', 'REVERSED')`) on each category's Asset and Accumulated Depreciation accounts:
- **Gross Asset Cost** (Register vs. GL, `costVariance`)
- **Accumulated Depreciation** (Register vs. GL, `accumulatedDepreciationVariance`)
- **Net Book Value** (Register vs. GL, `netBookValueVariance`, `isReconciled`)

Discrepancies are surfaced transparently without fabricating adjustment entries.
