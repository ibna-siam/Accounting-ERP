# Reporting Performance & Indexing (Phase 10)

## Existing Index Leverage (Zero New Migrations Required)
Verified against `src/lib/db/schema/accounting.ts`:
- `journal_entries` already has composite indexes on `(company_id, transaction_date)` and `(company_id, status)`.
- `journal_lines` already has composite indexes on `(company_id, account_id)` and `(journal_entry_id)`.
- `accounts` already has `(company_id, code)` and `(company_id, category)`.

## Design Decisions
- All reporting queries execute server-side filtered by `companyId`, `status`, and accounting `transactionDate`—never loading cross-company data or unposted drafts.
- Redis report caching is intentionally omitted to guarantee real-time ledger accuracy with zero risk of serving stale financial statements.
- Saved report configurations are intentionally deferred to avoid adding unnecessary schema tables in Phase 10.
