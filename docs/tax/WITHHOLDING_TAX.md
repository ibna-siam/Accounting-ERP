# Withholding Tax (WHT) Management

## 1. Configuration (`withholding_tax_codes`)

Supports configurable company-scoped withholding codes across categories:
- `SUPPLIER_PAYMENT`
- `CUSTOMER_RECEIPT`
- `PROFESSIONAL_SERVICE`
- `CONTRACTUAL`
- `OTHER`

Each code defines `rate_percent` (`> 0` and `<= 100`), effective dates (`effective_from`, `effective_to`), and validated company GL accounts (`payable_account_id`, `receivable_account_id`).

## 2. Recording & GL Posting (`withholding_tax_transactions`)

`recordWithholdingTransaction()` enforces idempotency (`(company_id, idempotency_key)`), contact company ownership, effective-date validity, and posts balanced double-entry journals exclusively via `AccountingPostingService`:

- **Supplier WHT (`PAYABLE`):**
  - `Dr` Offset Account (AP / Expense / Settlement Clearing) = `withheld_amount`
  - `Cr` Withholding Tax Payable Account = `withheld_amount`
- **Customer WHT Certificate (`RECEIVABLE`):**
  - `Dr` Withholding Tax Receivable / Tax Credit Asset = `withheld_amount`
  - `Cr` Offset Account (AR / Customer Settlement Clearing) = `withheld_amount`
