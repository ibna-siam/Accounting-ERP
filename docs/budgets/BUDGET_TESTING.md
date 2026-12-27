# Phase 12: Budget Testing & Verification

**Test Suite:** `src/__tests__/budgets.test.ts`

---

## 1. Automated Unit & Contract Tests (6 Tests in `budgets.test.ts`)

1. **Deterministic Allocation Engine:** Verifies `buildFiscalPeriodKeys`, `allocateEqual` (including `1000 / 12` rounding reconciliation to exact `1000.0000`), `allocateByPercentages` (valid 100% split + rejection of non-100% splits), and `allocateByWeights`.
2. **Variance Directionality & Zero-Budget Safety:** Verifies `INCOME` (`Actual - Budget`), `EXPENSE` (`Budget - Actual`), favorable/unfavorable flags, and zero-budget safety (`variancePercent === null`, `utilizationPercent === null`, no `NaN`/`Infinity`).
3. **Lifecycle State Machine:** Verifies allowed transitions (`DRAFT → SUBMITTED → APPROVED → PUBLISHED → ARCHIVED`, rejection loop) and rejects illegal transitions (e.g. `DRAFT → PUBLISHED`, `PUBLISHED → DRAFT`, `ARCHIVED → DRAFT`).
4. **CSV Parser Validation:** Verifies valid multi-row CSV parsing, negative-amount rejection, invalid period-key rejection, and duplicate key detection.
5. **RBAC Catalog Integrity:** Verifies all 17 `budgets.*` permissions are registered in `PERMISSION_CATALOG` and mapped to appropriate system roles.
6. **API Route Security Guards:** Verifies unauthenticated `GET /api/budgets`, `GET /api/budgets/variance`, `GET /api/budgets/controls`, and malformed `POST /api/budgets` return `401` / `400` without leaking internals.

---

## 2. Full Regression Suite Results

- **Unit & Contract Tests (`npm.cmd test`):** **10 test files, 72 tests passed (100%)**.
- **TypeScript (`npm.cmd run typecheck`):** **0 errors**.
- **Next.js Production Build (`npm.cmd run build`):** Verified cleanly compiling all routes including `/budgets`, `/budgets/[id]`, `/budgets/variance`, `/budgets/controls`, and all `/api/budgets/*` endpoints.
