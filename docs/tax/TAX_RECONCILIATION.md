# Tax-to-General-Ledger Reconciliation

## 1. Reconciliation Engine (`getTaxGlReconciliation`)

`getTaxGlReconciliation(companyId)` verifies that the tax subledger (`tax_transactions` + `POSTED` `tax_adjustments`) reconciles with authoritative posted General Ledger balances (`journal_entries` + `journal_lines`):

- **Register Net Liability:** `outputTaxAmount - recoverableInputTax + adjustmentsAmount`.
- **GL Output Tax Liability:** Sum of `(credits - debits)` across `POSTED` and `REVERSED` journal lines on `sales_settings.default_tax_payable_account_id` and all `tax_jurisdictions.output_tax_account_id`.
- **GL Input Tax Asset:** Sum of `(debits - credits)` across `POSTED` and `REVERSED` journal lines on `purchase_settings.default_input_tax_account_id` and all `tax_jurisdictions.input_tax_account_id`.
- **GL Net Tax Position:** `glOutputLiability - glInputAsset`.
- **Variance & Status:** `difference = registerNetLiability - glNetTaxPosition`, flagged `isReconciled = |difference| <= 0.01`.
- **Withholding Payable Outstanding:** Aggregates unremitted `DEDUCTED` supplier WHT (`withheldAmount - settledAmount`).
