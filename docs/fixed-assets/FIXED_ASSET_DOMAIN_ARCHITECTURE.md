# Fixed Asset Domain Architecture (Phase 11)

## Overview
Phase 11 establishes a company-scoped Fixed Asset Management subledger (`src/lib/db/schema/fixed-assets.ts`, `src/server/fixed-assets/`) where the Fixed Asset Register tracks operational lifecycle while the General Ledger (`AccountingPostingService`) remains the sole authoritative source for financial statements.

## Components
- **Schema (7 tables):** `fixed_asset_settings`, `asset_categories`, `fixed_assets`, `depreciation_runs`, `depreciation_run_items`, `asset_transfers`, `asset_adjustments`.
- **Services:** `depreciation-engine.ts`, `categories-service.ts`, `assets-service.ts`, `depreciation-run-service.ts`, `disposal-service.ts`.
- **Policy Boundaries:** Revaluation and impairment are deferred pending formal accounting policy specification; Units of Production is deferred; AI is permanently excluded.
