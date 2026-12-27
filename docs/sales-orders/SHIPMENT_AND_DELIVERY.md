# Phase 15: Shipment & Delivery Management

**Source Files:** `src/server/sales-orders/fulfillment-service.ts`, `src/server/sales-orders/pdf-service.ts`

- **Shipments (`dispatchShipment`):** Supports multiple partial shipments per order, configurable carrier/delivery method/tracking number (no fake live carrier API), immutable delivery address snapshot, and `(company_id, idempotency_key)` idempotency.
- **Delivery Status (`updateShipmentStatus`):** Controlled transitions `DISPATCHED → DELIVERED / FAILED / RETURNED` with operator notes and audit history.
- **Documents:** Printable Sales Order, Picking List, Packing Slip, and Delivery Note PDFs rendered via `pdf-lib`.
