# Tax Management REST API Reference

All endpoints enforce company-scoped RBAC via `requirePermission()`, Zod payload validation, and structured correlation-ID error responses (`toErrorPayload`).

| Endpoint | Method | Action / Query | Required Permission |
|---|---|---|---|
| `/api/tax/configuration` | `GET` | List jurisdictions (masked tax IDs), tax codes, WHT codes | `tax.view` |
| `/api/tax/configuration` | `POST` | `action: "create_jurisdiction"` | `tax.registrations.manage` |
| `/api/tax/configuration` | `POST` | `action: "create_code"` | `tax.codes.manage` |
| `/api/tax/configuration` | `POST` | `action: "create_wht_code"` | `tax.withholding.manage` |
| `/api/tax/transactions` | `GET` | List consolidated tax register + adjustments (`direction`, `startDate`, `endDate`) | `tax.view` |
| `/api/tax/transactions` | `POST` | `action: "create_adjustment"` | `tax.adjustments.create` |
| `/api/tax/transactions` | `POST` | `action: "approve_adjustment"` | `tax.adjustments.approve` |
| `/api/tax/withholding` | `GET` | List withholding tax transactions | `tax.view` |
| `/api/tax/withholding` | `POST` | Record WHT deduction/certificate & post GL journal | `tax.withholding.manage` |
| `/api/tax/periods` | `GET` | List tax periods | `tax.view` |
| `/api/tax/periods` | `POST` | `action: "create_period"` | `tax.periods.manage` |
| `/api/tax/periods` | `POST` | `action: "reopen_period"` | `tax.periods.reopen` |
| `/api/tax/returns` | `GET` | List prepared VAT/GST returns | `tax.view` |
| `/api/tax/returns` | `POST` | `action: "prepare"` or `"review"` | `tax.returns.prepare` |
| `/api/tax/returns` | `POST` | `action: "approve"` or `"finalize"` | `tax.returns.approve` |
| `/api/tax/reports` | `GET` | `format=json` (reconciliation & summaries) | `tax.reports.view` |
| `/api/tax/reports` | `GET` | `format=pdf&returnId=<uuid>` or `format=csv` | `tax.export` |
