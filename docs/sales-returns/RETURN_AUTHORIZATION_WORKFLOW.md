# Phase 16: Return Authorization (RMA) Workflow

**Source File:** `src/server/sales-returns/returns-service.ts`

- Atomic company-scoped numbering (`RMA-0001`) locked with `SELECT ... FOR UPDATE`.
- Supports returns originating from an issued/paid Invoice, a Sales Order, a Delivered Shipment, or an authorized manual return.
- Enforces company and customer matching across all referenced origin documents.
- Tracks line-level `original_quantity`, `previously_returned_quantity`, `requested_quantity`, `received_quantity`, `inspected_quantity`, `restocked_quantity`, `quarantined_quantity`, `damaged_quantity`, and `written_off_quantity`.
