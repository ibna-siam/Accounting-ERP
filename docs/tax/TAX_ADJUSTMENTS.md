# Controlled Tax Adjustments

## 1. Governance & Separation of Duties

`tax_adjustments` provides an auditable workflow for statutory rounding, prior-period corrections, partial-exemption true-ups, and output/input tax adjustments without permitting direct unreviewed edits to `tax_transactions`.

1. **Submission (`createTaxAdjustment` — `tax.adjustments.create`):**
   - Requires positive `taxAmount`, mandatory `reason` (3–500 chars), `adjustmentType` (`OUTPUT_TAX`, `INPUT_TAX`, `PRIOR_PERIOD`, `ROUNDING`, `CORRECTION`), `direction` (`INCREASE_LIABILITY` or `DECREASE_LIABILITY`), `taxAccountId`, `offsetAccountId`, and `idempotencyKey`.
   - Assigns sequential number `TADJ-0001` in `SUBMITTED` status (no GL impact until approved).
2. **Approval & GL Posting (`approveAndPostTaxAdjustment` — `tax.adjustments.approve`):**
   - Enforces **separation of duties** (`createdByUserId !== actorUserId`).
   - Posts balanced journal entry via `AccountingPostingService` (`sourceType: "ADJUSTMENT"`):
     - `INCREASE_LIABILITY`: `Dr Offset Account / Cr Tax Control Account`
     - `DECREASE_LIABILITY`: `Dr Tax Control Account / Cr Offset Account`
   - Transitions status to `POSTED` and records `tax.adjustment_posted` audit event.
