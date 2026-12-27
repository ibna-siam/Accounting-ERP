# Tax Integration (Phase 17)

## 1. Centralized Tax Calculation

`calculateExpenseClaimLine` delegates tax calculation directly to Phase 17 `calculateCentralizedTaxLine` (`direction: "INPUT"`):
- Supports `EXCLUSIVE`, `INCLUSIVE`, and `EXEMPT` treatments.
- Respects `STANDARD`, `ZERO_RATED`, `EXEMPT`, and `OUT_OF_SCOPE` categories.
- Splits input tax into `recoverableTaxAmount` and `nonRecoverableTaxAmount` based on `tax_codes.recoverable_percent`.
- Non-recoverable input tax is absorbed into the expense account debit (`taxableAmount + nonRecoverableTaxAmount`).
- Validates tax code effective dates (`isTaxEffectiveOnDate`) against each line's `expenseDate`.

## 2. Tax Transaction Register Synchronization

`syncPostedTaxRegister()` in `src/server/tax/register-returns-service.ts` was extended to include posted, non-reversed, non-rejected `expense_claim_lines` as `INPUT` rows (`sourceType: "EXPENSE_CLAIM_LINE"`, `sourceNumber: "{claimNumber}-L{lineNumber}"`), automatically feeding VAT/GST returns and Tax-to-GL reconciliation.
