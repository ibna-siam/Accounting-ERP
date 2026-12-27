# Asset Transfer Workflow (Phase 11)

## Implementation (`transferFixedAsset()` in `src/server/fixed-assets/assets-service.ts`)
- Records operational transfers between `location` and/or `department` in `asset_transfers` with `effectiveDate`, `reason`, and `transferredByUserId`.
- Updates `fixed_assets.location` and `fixed_assets.department` atomically inside a company-scoped transaction.
- **Zero Unnecessary GL Entries:** Operational transfers do not generate General Ledger postings.
- Cross-company asset transfers and transfers of disposed/written-off assets are strictly blocked.
