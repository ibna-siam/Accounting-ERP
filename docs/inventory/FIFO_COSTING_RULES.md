# Phase 13: FIFO Costing Rules

**Source Files:** `src/server/inventory/costing-engine.ts`, `src/server/inventory/ledger-service.ts`

---

## 1. Layer Creation & Chronological Consumption

- Every inbound movement creates an `OPEN` row in `inventory_cost_layers` capturing `receipt_date`, `original_quantity`, `remaining_quantity`, `unit_cost`, and `remaining_value`.
- Outbound movements select `OPEN` layers for `(company_id, item_id, warehouse_id)` ordered by `receipt_date ASC, created_at ASC` under a `FOR UPDATE` row lock.
- Partial layer consumption decrements `remaining_quantity` and `remaining_value`.
- **Exact Exhaustion Residual Rule:** When a layer's `remaining_quantity` reaches `0.0000`, the consumed value equals the layer's exact `remaining_value` and status transitions to `EXHAUSTED`, guaranteeing zero rounding dust.
