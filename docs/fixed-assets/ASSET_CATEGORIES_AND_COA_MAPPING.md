# Asset Categories & COA Mapping (Phase 11)

## Implementation
- **Table:** `asset_categories` (`src/lib/db/schema/fixed-assets.ts`).
- **Service / API / UI:** `categories-service.ts` / `/api/fixed-assets/categories` / `/fixed-assets/categories`.

## Account Validation Rules
Every category maps 5 company-owned, active, postable Chart of Accounts entries (strictly blocking `AR_CONTROL` and `AP_CONTROL`):
1. `assetAccountId` — `ASSET`
2. `accumulatedDepreciationAccountId` — `ASSET` (contra-asset)
3. `depreciationExpenseAccountId` — `EXPENSE`
4. `disposalGainAccountId` — `INCOME`
5. `disposalLossAccountId` — `EXPENSE`

Deactivating a category with `DRAFT` or `ACTIVE` assets is blocked (`ConflictError`).
