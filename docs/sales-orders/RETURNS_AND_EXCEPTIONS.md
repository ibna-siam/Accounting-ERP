# Phase 15: Returns & Delivery Exceptions

- `updateShipmentStatus()` records `FAILED` or `RETURNED` delivery statuses with mandatory `exceptionReason` and structured `audit_logs` entries.
- Rather than building a competing return accounting engine, financial adjustments for customer returns continue to flow through Phase 7 **Credit Notes** (`/api/sales/credit-notes`) and physical saleable returns flow through Phase 13 **Inventory Customer Returns** (`POST /api/inventory/movements` with `action: "customer_return"`).
