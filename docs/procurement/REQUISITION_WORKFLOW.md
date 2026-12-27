# Phase 14: Purchase Requisition Workflow

**Source File:** `src/server/procurement/requisitions-quotations-service.ts`

- **Lifecycle:** `DRAFT → SUBMITTED → APPROVED / REJECTED → CONVERTED` (plus `CANCELLED`).
- **Governance:** Separation of duties prevents the requester from approving their own requisition.
- **Conversion:** `convertRequisitionToPo()` converts an `APPROVED` requisition into a `DRAFT` Purchase Order, linking `converted_po_id` and blocking duplicate conversion.
- **Accounting Impact:** Zero GL entries and zero approved budget commitment until converted into an approved Purchase Order.
