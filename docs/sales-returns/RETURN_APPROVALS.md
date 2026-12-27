# Phase 16: Return Approvals & Lifecycle

**Source Files:** `src/server/sales-returns/engine.ts`, `src/server/sales-returns/returns-service.ts`

```
DRAFT → SUBMITTED → UNDER_REVIEW / ON_HOLD → APPROVED → AWAITING_RECEIPT → PARTIALLY_RECEIVED / RECEIVED → INSPECTED → PARTIALLY_PROCESSED / PROCESSED → CLOSED
```

- Enforces separation of duties (`allow_self_approval = false` by default): the creator or submitter cannot approve their own RMA.
- Rejections require a mandatory `rejection_reason`.
- Cancellation is blocked once a Credit Note has been generated.
