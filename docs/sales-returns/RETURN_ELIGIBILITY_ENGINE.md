# Phase 16: Return Eligibility Engine

**Source File:** `src/server/sales-returns/engine.ts` (`evaluateReturnEligibility`)

- Deterministically computes `remainingReturnableQuantity = max(0, originalQuantity - previouslyReturnedQuantity - activePendingQuantity)`.
- Rejects any return request exceeding remaining returnable quantities across active RMAs on the same invoice lines.
- Enforces configurable `return_window_days` (default `30` days from original transaction date) unless an authorized window override is supplied.
- Rejects return request dates earlier than the original transaction date.
- **Documented Schema Boundary:** Serial/batch tracking is not present in the Phase 13 item schema and is explicitly deferred rather than inventing an incompatible product model.
