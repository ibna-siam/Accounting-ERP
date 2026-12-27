# Phase 14: Procurement Data Model

**Schema File:** `src/lib/db/schema/procurement.ts`  
**Local Migration:** `drizzle/migrations/0009_pale_sersi.sql` (Strictly additive, 11 new tables → 83 total; **NOT yet applied to live Neon**)

---

## 1. Tables Added (11)

1. `procurement_settings` — Company-scoped atomic sequence counters (`PO-`, `REQ-`, `RFQ-`, `GRN-`), approval thresholds, over-delivery policy, and 3-way match tolerances (`qty_tolerance_percent`, `price_tolerance_percent`, `amount_tolerance_value`).
2. `purchase_requisitions` — Internal purchase requests (`DRAFT → SUBMITTED → APPROVED / REJECTED → CONVERTED / CANCELLED`).
3. `purchase_requisition_lines` — Requested items/services with estimated costs.
4. `supplier_quotation_requests` — RFQs sent to one or more suppliers.
5. `supplier_quotations` — Recorded supplier quotes with explicit nullable delivery/terms fields and selection justification.
6. `purchase_orders` — Central PO header with `revision_number`, `parent_po_id`, `status`, `billing_status`, `received_value`, `billed_value`, and `open_commitment_amount`.
7. `purchase_order_lines` — Ordered, received, and billed quantities per line (supports inventory items, non-inventory items, and services).
8. `purchase_order_approvals` — Immutable approval/rejection decision log.
9. `goods_receipts` — Physical Goods Receipt Notes (`POSTED` / `REVERSED`) with `(company_id, idempotency_key)` uniqueness.
10. `goods_receipt_lines` — Accepted vs rejected/damaged quantities linked to `inventory_movements.id`.
11. `three_way_matches` — PO ↔ GRN ↔ Supplier Bill evaluations, variances, tolerance flags, and audited exception approvals.
