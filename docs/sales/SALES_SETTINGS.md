# Sales Settings (Phase 7)

## Implementation
- **Table:** `sales_settings` (1-to-1 per company, `company_id` unique) and `sales_tax_rates` (company-scoped configurable tax rates).
- **Service:** `src/server/sales/settings-service.ts` (`getOrInitSalesSettings`, `updateSalesSettings`, `listSalesTaxRates`, `createSalesTaxRate`).
- **API:** `GET/POST /api/sales/settings` (`sales_settings.view`, `sales_settings.manage`).

## Configuration Fields
- `defaultArAccountId` — Required Accounts Receivable control account (validated against company COA).
- `defaultSalesAccountId` — Default sales revenue account.
- `defaultTaxPayableAccountId` — Default sales tax payable liability account.
- `defaultPaymentTermsDays` — Default due-date offset (default: 30 days).
- `invoicePrefix`, `estimatePrefix`, `creditNotePrefix` — Configurable prefixes (`INV-`, `EST-`, `CN-`).
- `nextInvoiceNumber`, `nextEstimateNumber`, `nextCreditNoteNumber` — Atomic row-locked sequence counters.
- `defaultCurrency`, `defaultFooter`, `defaultTemplate`.

## Validation Rules
- Every referenced account ID is verified to belong to the active `companyId` before persisting.
- Tax rate codes must be unique per company (`sales_tax_rates_company_code_idx`).
- All updates emit `sales_settings.updated` or `sales_tax_rate.created` audit events.
