# Phase 13: Inventory Data Model

**Schema File:** `src/lib/db/schema/inventory.ts`  
**Local Migration:** `drizzle/migrations/0008_wise_flatman.sql` (Strictly additive, 11 new tables; **NOT yet applied to live Neon**)

---

## 1. Table Inventory (11 New Tables → 72 Total)

1. `inventory_settings` — Company-scoped valuation defaults, negative-stock policy, default COA accounts, and sequential numbering counters (`ITEM-`, `TRF-`, `CNT-`, `ADJ-`).
2. `inventory_units` — Company-scoped units of measure with `decimal_precision` and deterministic `conversion_factor` (`NUMERIC(19, 6)`).
3. `inventory_categories` — Hierarchical product categories with validated default COA mappings.
4. `inventory_warehouses` — Multi-warehouse master records (`code`, `name`, `address`, `is_default`, `is_active`).
5. `inventory_items` — Unified catalog supporting `INVENTORY`, `NON_INVENTORY`, and `SERVICE` items, `valuation_method` (`FIFO` | `WEIGHTED_AVERAGE`), reorder thresholds, preferred supplier, and COA account mappings.
6. `inventory_stock_balances` — Perpetual `(company_id, item_id, warehouse_id)` balance snapshot (`quantity_on_hand`, `quantity_reserved`, `average_unit_cost`, `total_value`), updated atomically under `FOR UPDATE` row lock.
7. `inventory_movements` — Immutable stock movement ledger with unique `(company_id, idempotency_key)` and linked `journal_entry_id`.
8. `inventory_cost_layers` — Chronological FIFO receipt layers (`original_quantity`, `remaining_quantity`, `unit_cost`, `remaining_value`, `status: OPEN | EXHAUSTED`).
9. `inventory_transfers` — Value-preserving internal warehouse transfers (`IN_TRANSIT` → `COMPLETED`) linking `out_movement_id` and `in_movement_id`.
10. `inventory_counts` — Physical stock count sessions (`DRAFT` → `SUBMITTED` → `APPROVED` → `POSTED` / `REJECTED`).
11. `inventory_count_lines` — Per-item system vs counted quantities, variances, and links to posted adjustment movements.
