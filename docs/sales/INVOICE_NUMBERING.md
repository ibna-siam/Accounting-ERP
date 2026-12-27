# Invoice Numbering (Phase 7)

## Atomic Sequence Allocation
Implemented in `allocateNextDocumentNumber(tx, companyId, kind)` (`src/server/sales/settings-service.ts`).

### Mechanism
Inside the active PostgreSQL transaction:
```sql
UPDATE sales_settings
SET next_invoice_number = next_invoice_number + 1, updated_at = NOW()
WHERE company_id = $1
RETURNING invoice_prefix, next_invoice_number - 1 AS allocated;
```

## Guarantees
- **Zero `MAX(number) + 1` Race Conditions:** PostgreSQL acquires a row-level lock on the company's `sales_settings` row during the `UPDATE`, serializing concurrent issuances cleanly.
- **Draft Isolation:** Draft invoices store `invoice_number = NULL` and only receive a sequential number (`INV-0001`, etc.) upon issuance.
- **Uniqueness Constraint:** `invoices_company_number_idx` enforces uniqueness per company.
- **Company Isolation:** Sequences are strictly scoped per `company_id`.
