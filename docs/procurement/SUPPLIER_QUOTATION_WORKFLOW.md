# Phase 14: Supplier Quotation & Comparison Workflow

**Source Files:** `src/server/procurement/engine.ts`, `src/server/procurement/requisitions-quotations-service.ts`

- **RFQ Creation (`createRfq`):** Allocates atomic `RFQ-` number, records invited suppliers and requested items, and never claims an email was sent when no email provider is configured.
- **Quotation Recording (`recordSupplierQuotation`):** Captures supplier reference, validity, subtotal, discount, tax, delivery charges, and nullable `estimated_delivery_days` / `payment_terms_days`.
- **Comparison (`compareSupplierQuotations`):** Ranks quotes deterministically by total amount, computes exact `varianceFromLowest`, and preserves `null` flags (`hasDeliveryEstimate`, `hasPaymentTerms`) so missing data is never confused with zero.
- **Selection (`selectWinningQuotation`):** Never auto-selects a winner; requires an authorized user and mandatory justification (`>= 5` chars) recorded in `audit_logs`.
