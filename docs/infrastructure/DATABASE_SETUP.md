# Database Setup (Neon PostgreSQL + Drizzle ORM)

**Phase:** Phase 3 (Infrastructure Foundation Only)  
**Date:** 2026-12-21  

---

## 1. Driver & Connection Architecture
- **Runtime Driver:** `@neondatabase/serverless` (`Pool` with `ws` WebSocket constructor) wrapped by `drizzle-orm/neon-serverless` in [client.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/client.ts).
- **Why `Pool` over `neon-http`:** Accounting postings require interactive multi-statement ACID `db.transaction()` blocks (`withTransaction()` in [with-transaction.ts](file:///d:/Project/Accounting%20ERP/src/server/transactions/with-transaction.ts)).
- **Connection Reuse:** In non-production (`NODE_ENV !== "production"`), `Pool` and `Drizzle` instances are cached on `globalThis` to prevent exhausting connections during Next.js HMR.
- **Pooled vs. Unpooled:**
  - `DATABASE_URL` (pooled endpoint) is used by the Next.js app runtime.
  - `DATABASE_URL_UNPOOLED` (direct endpoint) is used by `drizzle-kit` in [drizzle.config.ts](file:///d:/Project/Accounting%20ERP/drizzle.config.ts) for schema migrations.

## 2. Phase 3 Scope Boundary
- Schema barrel ([index.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/schema/index.ts)) and relations barrel ([relations.ts](file:///d:/Project/Accounting%20ERP/src/lib/db/relations.ts)) are intentionally empty.
- No accounting tables (`accounts`, `journal_entries`, `invoices`, etc.) or Neon DB branches were created in Phase 3.
