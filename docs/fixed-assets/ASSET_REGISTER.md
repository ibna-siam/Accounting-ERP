# Fixed Asset Register (Phase 11)

## Implementation
- **Table:** `fixed_assets` (unique `(company_id, asset_code)` and `(company_id, source_bill_line_id)`).
- **Atomic Numbering:** `allocateNextAssetCode()` in `src/server/fixed-assets/categories-service.ts` uses row-locked in-place increment on `fixed_asset_settings` (`FA-0001`, `FA-0002`, ...), eliminating `MAX+1` race conditions.
- **Lifecycle Statuses:** `DRAFT` → `ACTIVE` → `FULLY_DEPRECIATED` → `DISPOSED` / `WRITTEN_OFF` / `ARCHIVED`.
- **Immutability:** Draft assets do not affect the GL; capitalized historical cost cannot be silently edited after activation.
