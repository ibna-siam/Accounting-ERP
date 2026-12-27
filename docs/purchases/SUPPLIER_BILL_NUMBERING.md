# Supplier Bill & Payment Numbering (Phase 8)

## Atomic Sequence Allocation
Implemented in `allocateNextPurchaseDocumentNumber(tx, companyId, kind)` (`src/server/purchases/settings-service.ts`), covering `BILL`, `SUPPLIER_CREDIT_NOTE`, `SUPPLIER_PAYMENT`, and `CUSTOMER_RECEIPT`.

### Mechanism
Inside an active PostgreSQL transaction, increments the counter column in-place on `purchase_settings` using `UPDATE ... SET next_* = next_* + 1 WHERE company_id = $1 RETURNING prefix, next_* - 1`.

## Guarantees
- Row-level lock on `purchase_settings` serializes concurrent issuances cleanly.
- Zero `MAX(number) + 1` race conditions.
- Enforced by unique indexes (`supplier_bills_company_number_idx`, `supplier_credit_notes_company_number_idx`, `payments_company_number_idx`).
