# Asset Acquisition & Capitalization (Phase 11)

## Two Supported Acquisition Paths (`capitalizeFixedAsset()`)
1. **From Supplier Bill (`mode: "FROM_SUPPLIER_BILL"`):**
   - References `sourceBillId` and `sourceBillLineId` (enforced unique per company via `fixed_assets_company_bill_line_idx` to prevent duplicate capitalization).
   - Verifies the supplier bill is posted (`ISSUED`/`PARTIALLY_PAID`/`PAID`) and the bill line posted to `category.assetAccountId`.
   - Activates the asset linked to `bill.journalEntryId` **without** creating a duplicate GL entry.
2. **Direct Acquisition (`mode: "DIRECT_ACQUISITION"`):**
   - Posts balanced GL journal via `AccountingPostingService.postJournal()`: Debit `category.assetAccountId` / Credit validated `creditAccountId` (Cash/Bank or AP).
   - Enforces idempotency, period lock dates, and full audit logging.
