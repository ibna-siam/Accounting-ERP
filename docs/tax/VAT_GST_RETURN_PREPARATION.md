# VAT / GST Return Preparation

## 1. Box-Level Return Aggregation (`tax_returns`)

`prepareVatGstReturnDraft()` synchronizes `tax_transactions` and aggregates posted tax rows and `POSTED` `tax_adjustments` falling within `[period.startDate, period.endDate]` into 11 standardized compliance boxes:

1. `standard_rated_sales`
2. `zero_rated_sales`
3. `exempt_sales`
4. `out_of_scope_sales`
5. `output_tax_amount`
6. `standard_rated_purchases`
7. `recoverable_input_tax`
8. `non_recoverable_input_tax`
9. `adjustments_amount`
10. `net_tax_payable`
11. `net_tax_recoverable`

## 2. Controlled Lifecycle & Duplicate Prevention

- **State Machine:** `DRAFT → UNDER_REVIEW → APPROVED → FINALIZED`.
- **Separation of Duties:** The user who prepared the return (`preparedByUserId`) cannot approve it (`tax.returns.approve`).
- **Duplicate Finalization Block:** Both `prepareVatGstReturnDraft` and `transitionVatGstReturn(..., "finalize")` reject duplicate `FINALIZED` returns for the same jurisdiction and period.
- **Explicit Filing Boundary:** Every return JSON `box_breakdown`, UI banner, and exported PDF carries an explicit disclaimer that the return is an internal compliance snapshot and not an automated electronic filing with any government tax portal.
