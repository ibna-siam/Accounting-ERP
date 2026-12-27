# Tax Period Management

## 1. Tax Period Model (`tax_periods`)

Each tax period is scoped to `(company_id, jurisdiction_id, period_key)` and tracks:
- `frequency`: `MONTHLY`, `QUARTERLY`, `ANNUAL`, or `CUSTOM`.
- `start_date`, `end_date` (`end_date >= start_date`), and `filing_due_date`.
- `status`: `OPEN`, `IN_PREPARATION`, `FINALIZED`, or `REOPENED`.

## 2. State Machine & Elevated Reopening

- `OPEN → IN_PREPARATION` (triggered automatically when preparing a draft VAT/GST return).
- `OPEN / IN_PREPARATION / REOPENED → FINALIZED` (triggered atomically when a VAT/GST return is finalized).
- `FINALIZED → REOPENED` (requires elevated permission `tax.periods.reopen`, mandatory `reason` >= 5 characters, and records `tax.period_reopened` audit event).
