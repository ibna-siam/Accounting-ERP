# Phase 14: Procurement API Reference

All endpoints require an authenticated session, verified organization/company membership, and explicit `procurement.*` RBAC permissions.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/procurement/requisitions` | `GET`, `POST` | List requisitions; actions: `create`, `submit`, `approve`, `reject`, `cancel`, `convert_to_po` |
| `/api/procurement/quotations` | `GET`, `POST` | List RFQs + ranked quotation comparison; actions: `create_rfq`, `record_quotation`, `select_quotation` |
| `/api/procurement/orders` | `GET`, `POST` | List POs; create Draft PO with atomic `PO-` numbering |
| `/api/procurement/orders/[id]` | `GET`, `POST` | PO detail (lines, approvals, GRNs, matches); actions: `submit`, `approve`, `reject`, `issue`, `cancel`, `close`, `revise` |
| `/api/procurement/orders/[id]/pdf` | `GET` | Render and stream A4 Purchase Order PDF (`pdf-lib`) |
| `/api/procurement/receipts` | `GET`, `POST` | List GRNs; actions: `post` (idempotent GRN + inventory receipt), `reverse` |
| `/api/procurement/matching` | `GET`, `POST` | List matches or `?report=summary` (summary, open orders, supplier performance); actions: `evaluate`, `resolve_exception` |
