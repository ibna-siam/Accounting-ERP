# General Ledger Reporting & Drill-Down (Phase 10)

## Traceability Chain
Every account row on the **Trial Balance**, **Profit & Loss**, and **Balance Sheet** links directly to `/accounting/general-ledger?accountId=<id>`, enabling full audit drill-down:

`Financial Statement` → `Account` → `General Ledger` (`/api/accounting/ledger`) → `Journal Entry` (`journal_entries`) → `Source Document` (`sourceType` + `sourceId`).

## Controls
- Powered by `getGeneralLedger()` (`src/server/accounting/ledger-service.ts`) with exact `decimal.js` running balances, deterministic ordering (`transactionDate`, `journalNumber`, `lineSequence`), and server-side pagination.
- Enforces `general_ledger.view` independently at the drill-down boundary so report viewers do not automatically bypass source-document RBAC.
