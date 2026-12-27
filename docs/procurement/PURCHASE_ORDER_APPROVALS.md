# Phase 14: Purchase Order Approvals

**Source File:** `src/server/procurement/orders-receipts-service.ts`

- **Separation of Duties:** When `procurement_settings.allow_self_approval === false` (default), the creator or submitter cannot approve their own PO.
- **Elevated Threshold Control:** POs with `total_amount >= elevated_approval_threshold` (default `10000.0000`) require the `procurement.orders.approve_elevated` permission.
- **Immutable Decision History:** Every approval or rejection writes an append-only row into `purchase_order_approvals` and emits a structured `audit_logs` event.
