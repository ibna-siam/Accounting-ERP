# Phase 15: Sales Order & Fulfillment Reporting

**Source File:** `src/server/sales-orders/reporting-service.ts`

- **Sales Order Summary:** Counts by lifecycle status (`DRAFT`, `SUBMITTED`, `CONFIRMED`, `PARTIALLY_FULFILLED`, `FULFILLED`, `INVOICED`), uninvoiced delivered orders, active reservations, open pick lists, dispatched/delivered shipments, and Order-to-Invoice value reconciliation.
- **Stock Reservation Report:** Live company-scoped reservations showing order number, SKU, warehouse, reserved/consumed/released quantities, and status.
- **Shipment & Delivery Report:** All shipments with order number, customer, warehouse, carrier/tracking details, and delivery confirmation status.
