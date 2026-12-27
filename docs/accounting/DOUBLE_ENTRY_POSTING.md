# Double-Entry Posting Rules

**Implementation:** `validateJournalLines()` & `AccountingPostingService.postJournal()` in [posting-service.ts](file:///d:/Project/Accounting%20ERP/src/server/accounting/posting-service.ts).

1. Minimum 2 journal lines; at least one debit and one credit.
2. No negative amounts; no dual debit+credit on a single line; no zero-only lines.
3. Exact `Decimal` equality: $\sum \text{Debit} = \sum \text{Credit}$.
4. All accounts must belong to the target `companyId`, be `ACTIVE`, and have `isPostable = true`.
5. Period & Two-Tier Lock Date checks via `assertDatePostingAllowed()`.
6. Database-backed idempotency via `accounting_idempotency_keys` (`UNIQUE (company_id, idempotency_key)`).
