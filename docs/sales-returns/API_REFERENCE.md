# Phase 16: Sales Returns API Reference

All endpoints live under `src/app/api/sales-returns/` and enforce server-side authentication, tenant membership, and `sales_returns.*` RBAC permissions.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/sales-returns` | `GET`, `POST` | List RMAs; create Draft RMA with eligibility & restocking fee calculation |
| `/api/sales-returns/[id]` | `GET`, `POST` | RMA detail; actions: `submit`, `review`, `approve`, `reject`, `hold`, `cancel`, `close`, `receive`, `inspect`, `generate_credit_note` |
| `/api/sales-returns/[id]/pdf` | `GET` | Stream A4 PDF (`docType=RMA_AUTHORIZATION\|RETURN_RECEIPT\|INSPECTION_REPORT\|REFUND_CONFIRMATION`) |
| `/api/sales-returns/refunds` | `GET`, `POST` | List refunds; actions: `request`, `approve`, `reject`, `process`, `reverse` |
| `/api/sales-returns/reports` | `GET` | Return financial reconciliation, disposition totals, reason analytics, and refund register |
