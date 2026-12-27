# Testing Strategy

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Test Pyramid & Tooling

- **Unit Tests (Vitest):** Pure domain logic—decimal arithmetic, tax calculations, Weighted Average / FIFO inventory math, depreciation formulas, bank rule matching.
- **Accounting Engine & DB Integration Tests (Vitest + Neon Dev/Test Branch):** Real PostgreSQL transactions testing `AccountingPostingService`, Drizzle queries, constraints, and rollbacks.
- **API & Authorization Tests:** Server Action & Route Handler tests verifying Zod validation, RBAC enforcement, and cross-tenant isolation.
- **End-to-End (E2E) Tests (Playwright):** Critical user journeys (Onboarding, O2C Invoice → Payment → Reconciliation, P2P Bill → Batch Pay, Period Lock).
- **Performance & Regression Tests:** Query plan (`EXPLAIN ANALYZE`) checks on 100k+ `journal_lines` Trial Balance / P&L aggregations.

---

## 2. Mandatory Accounting Invariants (Automated Test Suite)

Every CI run must verify these non-negotiable accounting invariants:
1. **Zero-Sum Rejection:** Submitting a `JournalEntry` where $\sum \text{baseDebit} \neq \sum \text{baseCredit}$ (even by `0.0001`) throws `UNBALANCED_JOURNAL` and rolls back the entire transaction.
2. **Immutability Enforcement:** Attempting to `UPDATE` or `DELETE` a `POSTED` `journal_entry` or `journal_line` fails deterministically.
3. **Control Account Guardrail:** `ManualJournalService` rejects direct postings to `ACCOUNTS_RECEIVABLE`, `ACCOUNTS_PAYABLE`, `BANK`, or `INVENTORY_ASSET`.
4. **Two-Tier Lock Dates:**
   - Posting on/before `softLockDate` fails for `BOOKKEEPER`, succeeds for `COMPANY_ADMIN`.
   - Posting on/before `hardLockDate` fails for **all** users including `COMPANY_ADMIN`.
5. **Idempotency:** Re-submitting the same `idempotencyKey` never creates a second `JournalEntry`.
6. **Reversal Symmetry:** Voiding an Invoice/Bill creates a mirror `JournalEntry` whose sum with the original entry equals `0.0000` per account.
7. **Cash vs. Accrual Reconciliation:** Unpaid invoices appear in Accrual P&L and are excluded from Cash Basis P&L until `CustomerPayment` allocation.
8. **Multi-Tenant Isolation:** User belonging only to `Company A` receives `403`/`404` when attempting to read, post, void, or presign documents for `Company B`.
