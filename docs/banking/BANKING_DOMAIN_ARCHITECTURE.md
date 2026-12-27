# Banking Domain Architecture (Phase 9)

## Overview
Phase 9 introduces the Banking, Cash Management & Bank Reconciliation domain as a company-scoped module inside the modular monolith. It strictly separates:
1. **Company Bank/Cash Accounts (`bank_accounts`):** Linked 1-to-1 to active, postable `ASSET` accounts in the company's Chart of Accounts (`accounts`).
2. **External Bank Statement Evidence (`bank_statement_imports`, `bank_statement_transactions`):** Imported CSV rows that NEVER auto-post to the General Ledger.
3. **Internal Accounting Entries (`journal_entries`, `journal_lines`):** Authoritative GL records created exclusively via `AccountingPostingService`.
4. **Matching & Reconciliation (`bank_transaction_matches`, `bank_reconciliations`, `bank_transfers`):** Deterministic 1-to-1 matching, inter-account transfers, and balanced period reconciliation.

## Strict Principles
- **Zero AI/LLM Features:** All matching and duplicate detection use deterministic rules and exact decimal arithmetic (`decimal.js`, `NUMERIC(19, 4)`).
- **Zero Duplicate GL Postings:** Importing or matching an existing receipt/payment/transfer never creates a second journal entry.
- **No Direct Bank Feeds:** Explicitly scoped to CSV statement import and manual categorization/transfers.
