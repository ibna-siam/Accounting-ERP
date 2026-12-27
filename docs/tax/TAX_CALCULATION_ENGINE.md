# Centralized Tax Calculation Engine

## 1. Exact Decimal Precision

Located in `src/server/tax/engine.ts`, all calculations use `decimal.js` with `Decimal.ROUND_HALF_UP` to 4 decimal places (`NUMERIC(19, 4)`). JavaScript floating-point math is never used.

## 2. `calculateCentralizedTaxLine`

Given `amountAfterDiscount`, `ratePercent`, `treatment`, `category`, `direction` (`OUTPUT` | `INPUT`), optional `recoverablePercent`, and optional `isReversal`:

- **Zero/Exempt/Out-of-Scope Guard:** If `treatment === "EXEMPT"`, `category !== "STANDARD"`, or `rate === 0`, `taxAmount = 0.0000` and `grossAmount = taxableAmount`.
- **Exclusive Treatment:**
  - `taxable = round4(amountAfterDiscount)`
  - `tax = round4(taxable * rate / 100)`
  - `gross = round4(taxable + tax)`
- **Inclusive Treatment:**
  - `gross = round4(amountAfterDiscount)`
  - `taxable = round4(gross / (1 + rate / 100))`
  - `tax = round4(gross - taxable)` (guarantees `taxable + tax === gross` with zero penny drift).
- **Recoverable vs Non-Recoverable Input Split (`direction === "INPUT"`):**
  - `recoverableTaxAmount = round4(tax * recoverablePercent / 100)`
  - `nonRecoverableTaxAmount = round4(tax - recoverableTaxAmount)`
- **Credit Note Reversal (`isReversal === true`):** Negates `taxableAmount`, `taxAmount`, `grossAmount`, `recoverableTaxAmount`, and `nonRecoverableTaxAmount`.
