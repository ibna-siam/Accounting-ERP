# Tax Reporting & Exports

## 1. Supported Report Outputs

Accessed via `GET /api/tax/reports` and `/tax/*` workspaces:

1. **JSON Executive & Reconciliation Report (`format=json`, `tax.reports.view`):**
   - Output tax, recoverable/non-recoverable input tax, adjustments, net payable/recoverable, GL output/input balances, reconciliation variance, withholding register, and prepared returns.
2. **VAT / GST Return Summary PDF (`format=pdf&returnId=<uuid>`, `tax.export`):**
   - Generated deterministically via `pdf-lib` (`renderVatReturnPdfBytes`) with company header, return status, internal-preparation compliance notice, and all 11 return boxes.
3. **Tax Transaction Register CSV (`format=csv`, `tax.export`):**
   - RFC-4180 CSV export with formula-injection sanitization (`sanitizeCsvCell` prefixes leading `=`, `+`, `-`, `@` with `'`), filterable by `direction`, `startDate`, and `endDate`.
