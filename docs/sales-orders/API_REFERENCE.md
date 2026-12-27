# Phase 15: Sales Orders API Reference

All routes live under `src/app/api/sales-orders/` and enforce server-side authentication, tenant membership, and `sales_orders.*` RBAC permissions.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/sales-orders` | `GET`, `POST` | List orders; `create` direct order or `convert_estimate` from an `ACCEPTED` estimate |
| `/api/sales-orders/[id]` | `GET`, `POST` | Full order detail; actions: `submit`, `approve`, `reject`, `confirm`, `cancel`, `close`, `amend`, `generate_invoice` |
| `/api/sales-orders/[id]/pdf` | `GET` | Stream A4 PDF (`docType=SALES_ORDER\|PICKING_LIST\|PACKING_SLIP\|DELIVERY_NOTE`) |
| `/api/sales-orders/reservations` | `GET`, `POST` | List active reservations; actions: `reserve` (idempotent, supports partial), `release` |
| `/api/sales-orders/fulfillment` | `GET`, `POST` | List shipments; actions: `create_pick`, `record_pick`, `create_package`, `dispatch_shipment`, `update_delivery` |
| `/api/sales-orders/reports` | `GET` | Order summary, Order-to-Invoice reconciliation, reservations, and shipments |
