# Reporting Data Source & Accounting Rules (Phase 10)

## Authoritative Source of Truth
- **Core Financial Statements (Trial Balance, P&L, Balance Sheet, Cash Flow):** Derived **exclusively** from `journal_entries` and `journal_lines` where `journal_entries.status IN ('POSTED', 'REVERSED')` and `journal_entries.company_id = activeCompanyId`.
- **Draft Exclusion:** `DRAFT` journals, unissued invoices, and unissued supplier bills are strictly excluded.
- **Reversals:** Both the original entry (`REVERSED`) and its linked reversal journal (`POSTED`) remain in the ledger and net out naturally without double-counting or deletion.
- **Date Basis:** Filtered by accounting `transaction_date`, never `created_at`.
- **Precision:** Exact `decimal.js` arithmetic (`NUMERIC(19, 4)`); zero floating-point money calculations.
- **AI Exclusion:** Zero AI/LLM features anywhere in reporting or analytics.
