# Bank Statement CSV Import (Phase 9)

## Supported Format
- **CSV (RFC-4180):** Pure TypeScript parser (`src/server/banking/csv-parser.ts`) with zero external dependencies. PDF/Excel import is not claimed or enabled.
- Supports quoted descriptions with embedded commas, escaped quotes, signed amount columns, separate debit/credit columns, accounting parentheses `(25.00)`, and `YYYY-MM-DD`, `MM/DD/YYYY`, `DD/MM/YYYY` date formats.
- Enforces 5 MB size cap and collects invalid rows into an explicit error report without silently discarding data.

## Workflow (`src/server/banking/imports-service.ts`, `/api/banking/imports`, `/banking/imports`)
1. **Preview (`action: "preview"`):** Parses CSV, validates rows, and checks deterministic `duplicateFingerprint` (SHA-256 of bankAccountId + date + signedAmount + normalized description + reference + externalId) and `externalTransactionId` against existing DB records.
2. **Confirm (`action: "confirm"`):** Persists `bank_statement_imports` batch and `bank_statement_transactions` rows. Strictly NEVER creates GL postings during import.
