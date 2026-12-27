# Phase 16: Credit Note Integration

**Source Files:** `src/server/sales/credit-notes-service.ts`, `src/server/sales-returns/financials-service.ts`

- `generateCreditNoteForReturn()` delegates directly to Phase 7 `createCreditNoteDraft()` and `issueCreditNote()` with `allowRefundableCredit: true`.
- Safely supports returns against `ISSUED`, `PARTIALLY_PAID`, and `PAID` invoices (clamping `invoices.outstanding_balance` at `0.0000` when the invoice was already paid and recording the excess as `customer_returns.refundable_balance`).
- Prevents duplicate credit notes via `customer_returns.credit_note_id`.
