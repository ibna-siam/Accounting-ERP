# Accounting Engine Architecture

- **Decimal Precision:** [index.ts](file:///d:/Project/Accounting%20ERP/src/lib/decimal/index.ts) (`decimal.js`, precision 28, `ROUND_HALF_UP`, `NUMERIC(19, 4)` storage). Zero JS floating-point math for money.
- **Single Write Boundary:** `AccountingPostingService` ([posting-service.ts](file:///d:/Project/Accounting%20ERP/src/server/accounting/posting-service.ts)) is the sole writer to `journal_entries` and `journal_lines`.
- **Database Immutability:** PostgreSQL triggers `trg_journal_entries_immutable` and `trg_journal_lines_immutable` in [0001_great_hawkeye.sql](file:///d:/Project/Accounting%20ERP/drizzle/migrations/0001_great_hawkeye.sql) block `UPDATE`/`DELETE` on `POSTED` and `REVERSED` rows.
