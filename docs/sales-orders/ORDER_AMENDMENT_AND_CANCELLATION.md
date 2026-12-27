# Phase 15: Order Amendment & Cancellation

**Source File:** `src/server/sales-orders/orders-service.ts`

- **Controlled Amendments (`amendSalesOrder`):** Approved, confirmed, or partially fulfilled orders cannot be silently overwritten. Amendments create `amendmentNumber + 1` referencing `parentOrderId`, preserving original values, shipped/invoiced quantities, and mandatory `amendmentReason`, and resetting `status = 'DRAFT'` for re-approval.
- **Controlled Cancellation (`transitionSalesOrder`):** Automatically releases all active stock reservations (`releaseOrderReservations`) and blocks cancellation of any order that already has shipped quantities (`quantityShipped > 0`).
