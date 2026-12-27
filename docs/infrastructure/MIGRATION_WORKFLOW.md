# Migration Workflow (Drizzle Kit + Neon PostgreSQL)

1. Define or update Drizzle schema modules under `src/lib/db/schema/` and export them from `src/lib/db/schema/index.ts`.
2. Generate explicit, version-controlled SQL migrations:
   ```powershell
   npm.cmd run db:generate
   ```
3. Inspect generated SQL in `drizzle/migrations/` before applying (never use `drizzle-kit push` against production).
4. Apply migrations to a Neon development/preview branch first using `DATABASE_URL_UNPOOLED`:
   ```powershell
   npm.cmd run db:migrate
   ```
5. Verify invariants and integration tests on the dev branch before promoting migrations to production.
