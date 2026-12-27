# Input and Output Tax Accounting

## 1. Output Tax (Sales & Customer Returns)

- **Sales Invoices:** Credit the company's Output Tax Payable control account (`sales_settings.default_tax_payable_account_id` or jurisdiction `output_tax_account_id`) when issued via `AccountingPostingService`.
- **Customer Credit Notes (Phase 7 & Phase 16 Returns):** Debit Output Tax Payable to reduce the company's statutory output tax liability in the credit note's issue period.

## 2. Input Tax (Purchases & Supplier Credits)

- **Supplier Bills:** Debit Recoverable Input Tax Asset (`purchase_settings.default_input_tax_account_id` or jurisdiction `input_tax_account_id`) for recoverable input tax; any non-recoverable portion (`100% - recoverable_percent`) is absorbed into expense/cost rather than claimed on VAT/GST returns.
- **Supplier Credit Notes:** Credit Input Tax Asset, reducing recoverable input tax in the return period.

## 3. Net VAT / GST Position

$$\text{Net Position} = \text{Output Tax} - \text{Recoverable Input Tax} + \text{Net Posted Adjustments}$$

- If $\text{Net Position} > 0$: recorded as `net_tax_payable`.
- If $\text{Net Position} < 0$: recorded as `net_tax_recoverable` (`|\text{Net Position}|`).
