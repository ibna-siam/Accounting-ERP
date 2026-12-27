# Centralized Tax Transaction Register

## 1. Authoritative Consolidation

`syncPostedTaxRegister(companyId)` in `src/server/tax/register-returns-service.ts` idempotently synchronizes posted source documents into `tax_transactions` using unique key `(company_id, source_type, source_id, tax_code)`:

| Source Document | Included Statuses | Register Direction | Sign Convention |
|---|---|---|---|
| Sales Invoices (`invoices`) | `ISSUED`, `PARTIALLY_PAID`, `PAID` | `OUTPUT` | Positive (`+`) |
| Customer Credit Notes (`credit_notes`) | `ISSUED` | `OUTPUT` | Negative (`-`, `is_reversed = true`) |
| Supplier Bills (`supplier_bills`) | `ISSUED`, `PARTIALLY_PAID`, `PAID` | `INPUT` | Positive (`+`) |
| Supplier Credit Notes (`supplier_credit_notes`) | `ISSUED` | `INPUT` | Negative (`-`, `is_reversed = true`) |

## 2. Exclusion Guarantees

- `DRAFT` and `VOID` invoices, credit notes, supplier bills, and supplier credits are strictly excluded.
- Estimate quotations, sales orders, and purchase orders never enter `tax_transactions` because they have no posted tax liability or recoverable input claim.
