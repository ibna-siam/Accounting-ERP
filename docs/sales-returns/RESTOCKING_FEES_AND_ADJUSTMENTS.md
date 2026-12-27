# Phase 16: Restocking Fees & Return Adjustments

**Source Files:** `src/server/sales-returns/engine.ts`, `src/server/sales-returns/financials-service.ts`

- `computeReturnCreditTotals()` computes `subtotal_amount`, `tax_adjustment_amount`, `restocking_fee_amount` (percentage of subtotal), `handling_fee_amount`, and transparent `net_credit_amount` using `decimal.js`.
- Validates that combined restocking and handling fees never exceed the gross return credit.
- Original invoice values are never silently altered; fees are preserved transparently on `customer_returns` and reflected proportionally when generating the Phase 7 Credit Note.
