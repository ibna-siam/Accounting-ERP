# Centralized Tax Code Configuration

## 1. Overview

`tax_codes` centralizes company-scoped tax classifications while remaining backward-compatible with `sales_tax_rates` (`linked_sales_tax_rate_id`) and `purchase_tax_rates` (`linked_purchase_tax_rate_id`).

## 2. Classifications & Rules

- **Categories (`TAX_CODE_CATEGORIES`):**
  - `STANDARD` — positive or zero statutory rate (`0 <= rate_percent <= 100`).
  - `ZERO_RATED` — taxable supply taxed at `0.0000%` (reported in Box 2 Zero-Rated Sales).
  - `EXEMPT` — exempt supply taxed at `0.0000%` (reported in Box 3 Exempt Sales).
  - `OUT_OF_SCOPE` — outside VAT/GST scope (`0.0000%`, reported in Box 4 Out-of-Scope Sales).
- **Validation Guard:** Non-standard categories (`ZERO_RATED`, `EXEMPT`, `OUT_OF_SCOPE`) strictly reject non-zero `ratePercent`.
- **Applicability:** `SALES`, `PURCHASE`, or `BOTH`.
- **Default Treatment:** `EXCLUSIVE`, `INCLUSIVE`, or `EXEMPT`.
- **Input Recovery Split:** `recoverable_percent` (`0.0000`–`100.0000`, default `100.0000`) governs how purchase input tax is split between recoverable input tax asset and non-recoverable expense.
- **Effective Dating:** `(company_id, code, effective_from)` unique index allows prospective statutory rate changes without altering prior-period transactions.
