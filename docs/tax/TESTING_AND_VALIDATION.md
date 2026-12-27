# Tax Management Testing & Validation

## 1. Automated Vitest Coverage (`src/__tests__/tax.test.ts`)

1. **Effective Dates & Masking:** Verifies `isTaxEffectiveOnDate` boundary checks (`effectiveFrom`, `effectiveTo`) and `maskTaxId` sensitive tax registration masking.
2. **Centralized Tax Engine:** Verifies `calculateCentralizedTaxLine` across `EXCLUSIVE` (15%), `INCLUSIVE` (20% gross-to-net extraction with zero penny drift), partial input tax recovery (`60%` recoverable / `40%` non-recoverable), credit note negative sign reversals, `ZERO_RATED` handling, and negative-base rejection.
3. **Withholding Tax Engine:** Verifies `calculateWithholdingTax` gross/withheld/net settlement arithmetic and invalid rate/amount rejection.
4. **VAT/GST Return Box Aggregation:** Verifies `aggregateVatGstReturnBoxes` across standard/zero-rated/exempt sales, credit-note output reversals, recoverable/non-recoverable input tax, liability-increasing/decreasing adjustments, `netTaxPayable`, and `netTaxRecoverable`.
5. **Lifecycle Guards:** Verifies `assertValidTaxPeriodTransition` and `assertValidTaxReturnTransition` allowed transitions and illegal transition rejections.
6. **RBAC & API Route Guards:** Confirms all 13 `tax.*` permissions in `PERMISSION_CATALOG` and verifies `400` validation rejections across all 6 `/api/tax/*` endpoints (`GET` and `POST`, including missing `returnId` on PDF export).
