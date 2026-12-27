# Phase 15: Sales Order Lifecycle

**Source File:** `src/server/sales-orders/engine.ts`

```
DRAFT → SUBMITTED → APPROVED → CONFIRMED → PARTIALLY_FULFILLED → FULFILLED → INVOICED → CLOSED
```

- Controlled exception paths: `SUBMITTED → REJECTED → DRAFT`, and `DRAFT / SUBMITTED / APPROVED / CONFIRMED → CANCELLED`.
- Server-side `assertValidSalesOrderTransition()` rejects all arbitrary status jumps.
- Billing status (`UNINVOICED`, `PARTIALLY_INVOICED`, `FULLY_INVOICED`) is tracked independently of operational fulfillment status.
