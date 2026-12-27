# Phase 13: Inventory Costing Engine

**Source File:** `src/server/inventory/costing-engine.ts`

---

## 1. Precision Standards

- **Quantities:** `NUMERIC(19, 4)` rounded with `Decimal.ROUND_HALF_UP`.
- **Unit Costs:** `NUMERIC(20, 8)` (`toFixedUnitCost8`) to preserve multi-unit division accuracy.
- **Inventory & COGS Values:** `NUMERIC(19, 4)` (`toFixedMoney4`).

## 2. Costing Method Lock

- Items inherit the company's `default_valuation_method` (`FIFO` or `WEIGHTED_AVERAGE`) at creation or specify an item-level method.
- Once any movement exists in `inventory_movements` for an item, `updateInventoryItem()` rejects any attempt to change `valuationMethod` with HTTP `409 Conflict` to protect historical COGS integrity.

## 3. Negative Stock Policy

- Company default: `allow_negative_stock = false` (blocks any issue exceeding available stock / FIFO layers).
- Prevents silent provisional costing distortions in FIFO and perpetual WAC.
