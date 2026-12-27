# Purchase Settings (Phase 8)

## Implementation
- **Tables:** `purchase_settings` (unique per `company_id`), `purchase_tax_rates` (unique `(company_id, code)`).
- **Service:** `src/server/purchases/settings-service.ts` (`getOrInitPurchaseSettings`, `updatePurchaseSettings`, `listPurchaseTaxRates`, `createPurchaseTaxRate`).
- **API:** `GET/POST /api/purchases/settings` (`purchases.settings.view`, `purchases.settings.manage`).

## Configuration Fields
- `defaultApAccountId` — Required AP Liability control account (validated against company COA).
- `defaultExpenseAccountId` — Default purchase expense/asset account.
- `defaultInputTaxAccountId` — Default input tax account.
- `defaultPaymentTermsDays` — Default due-date calculation offset (default: 30 days).
- Prefixes & atomic counters: `billPrefix` (`BILL-`), `supplierCreditNotePrefix` (`SCN-`), `paymentPrefix` (`PAY-`), `receiptPrefix` (`RCPT-`).
- `defaultCurrency`, `defaultTaxTreatment` (`EXCLUSIVE` | `INCLUSIVE` | `EXEMPT`), `defaultFooter`.
- No country-specific tax rates are hardcoded; all input tax rates are company-configured.
