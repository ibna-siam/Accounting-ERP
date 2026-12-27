# General Ledger

- **Service:** `getGeneralLedger()` in [ledger-service.ts](file:///d:/Project/Accounting%20ERP/src/server/accounting/ledger-service.ts).
- **Authoritative Source:** Queries exclusively from `journal_lines` joined with `POSTED`/`REVERSED` `journal_entries` and `accounts` (no independently stored running balances that can drift).
- **Capabilities:** Filter by `accountId`, `dateFrom`, `dateTo`, `journalNumber`, `reference`, `sourceType`; server-side pagination; exact `Decimal` running balance calculation.
