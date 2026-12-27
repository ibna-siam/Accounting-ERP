# Phase 14: Procurement Reporting

**Source File:** `src/server/procurement/reporting-service.ts`

1. **Procurement Summary:** PO counts by status, pending requisitions, open matching exceptions, total ordered/received/billed values, and total open purchase commitments.
2. **Open Purchase Orders:** Approved, issued, and partially received POs with ordered, received, billed, and remaining open commitment values.
3. **Supplier Performance:** Tracks PO count, delivered PO count, total ordered value, and on-time delivery rate — explicitly returning `null` when `deliveredCount === 0` so misleading scores are never fabricated.
4. **Goods Receipt Register:** All GRNs linked to PO number, supplier, warehouse, receipt date, and value.
5. **Three-Way Matching Exceptions:** All PO ↔ GRN ↔ Supplier Bill evaluations with quantity/amount variances and exception approval status.
