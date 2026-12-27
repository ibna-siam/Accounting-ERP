# Phase 14: Three-Way Matching (PO ↔ GRN ↔ Supplier Bill)

**Source Files:** `src/server/procurement/engine.ts`, `src/server/procurement/orders-receipts-service.ts`

- **Evaluation (`evaluateThreeWayMatch`):** Compares PO ordered quantity & amount, GRN received quantity, and Supplier Bill billed quantity & amount against company-scoped tolerances (`qty_tolerance_percent`, `price_tolerance_percent`, `amount_tolerance_value`).
- **Outcomes:** `MATCHED`, `PARTIALLY_MATCHED`, `QUANTITY_MISMATCH`, `PRICE_MISMATCH`, `OVER_BILLED`, `EXCEPTION_APPROVED`.
- **Controlled Exception Resolution:** Mismatches outside tolerance are never auto-approved; resolving requires `procurement.matching.override` permission and a mandatory audit reason (`>= 5` chars).
- **Commitment Reconciliation:** Matched bills update `purchase_orders.billed_value`, `billing_status`, and decrement `open_commitment_amount` so expenditure is never double-counted.
