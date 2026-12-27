# Tax & Discount Calculation Engine (Phase 7)

## Arithmetic Precision
All monetary calculations in `src/server/sales/calculations.ts` use `decimal.js` (`NUMERIC(19, 4)` persistence, `ROUND_HALF_UP` to 4 decimal places). Zero JavaScript floating-point math is used.

## Supported Discounts
- **Line-level:** `NONE`, `PERCENT` (0–100%), or `FIXED` (capped at line gross).
- **Invoice-level:** `NONE`, `PERCENT` (0–100%), or `FIXED` (capped at net line total), prorated deterministically across lines.

## Supported Tax Treatments
- **`EXCLUSIVE`:** Tax is calculated on top of the post-discount net line amount (`tax = net * rate / 100`).
- **`INCLUSIVE`:** Tax is extracted from the post-discount gross line amount (`net = gross / (1 + rate / 100)`, `tax = gross - net`).
- **`EXEMPT`:** Tax is forced to `0.0000` regardless of any attached rate.

## Neutrality Constraint
No country-specific tax rates or statutory VAT rules are hardcoded. All tax rates and tax liability accounts are configured per company in `sales_tax_rates`.
