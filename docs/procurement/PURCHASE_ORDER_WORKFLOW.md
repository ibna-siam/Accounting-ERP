# Phase 14: Purchase Order Workflow & Revisions

**Source File:** `src/server/procurement/orders-receipts-service.ts`

- **Atomic Numbering:** `allocateProcurementNumber(companyId, "po")` locks `procurement_settings` with `SELECT ... FOR UPDATE` to guarantee unique `PO-0001` sequences under concurrency.
- **Lifecycle:** `DRAFT → SUBMITTED → APPROVED → ISSUED → PARTIALLY_RECEIVED → RECEIVED → CLOSED` (plus `REJECTED` and `CANCELLED`).
- **Billing Status:** Tracked independently (`UNBILLED`, `PARTIALLY_BILLED`, `FULLY_BILLED`).
- **Controlled Revisions (`revisePurchaseOrder`):** Approved/Issued/Partially Received POs cannot be silently overwritten. Revisions clone the PO into `revisionNumber + 1` with `parentPoId`, mandatory `revisionReason`, preserved `quantityReceived` / `quantityBilled`, and `status = 'DRAFT'` requiring re-approval.
- **PDF Generation:** `GET /api/procurement/orders/[id]/pdf` renders a clean A4 Purchase Order PDF using `pdf-lib`.
