# Phase 13: Inventory Testing & Verification

**Test Suite:** `src/__tests__/inventory.test.ts`

---

## 1. Automated Tests (6 Tests in `inventory.test.ts`)

1. **Deterministic Unit Conversions:** Verifies `convertToBaseUnit` exact decimal outputs and rejection of zero/negative quantities or factors.
2. **FIFO Multi-Layer & Partial Consumption:** Verifies chronological layer consumption, partial depletion, exact exhaustion residual clearing, and negative-stock blocking.
3. **Perpetual Moving Weighted Average:** Verifies receipt average recalculation, partial issue costing, zero-dust full drain, and negative-stock blocking.
4. **FIFO Receipt-Layer Aging:** Verifies `0–30`, `31–60`, `61–90`, and `90+` day buckets against `asOfDate`.
5. **Lifecycle State Machines:** Verifies valid & invalid transitions for Warehouse Transfers and Physical Stock Counts.
6. **RBAC & API Guards:** Verifies all 21 `inventory.*` permissions in `PERMISSION_CATALOG` and `400` validation guards on `/api/inventory/items` and `/api/inventory/reports`.
