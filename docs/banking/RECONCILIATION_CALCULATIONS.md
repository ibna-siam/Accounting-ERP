# Reconciliation Calculations (Phase 9)

## Formula (`calculateReconciliationSummary()` in `src/server/banking/matching-engine.ts`)
Using exact `decimal.js` arithmetic (`NUMERIC(19, 4)`):

$$\text{Adjusted Bank Balance} = \text{Statement Closing Balance} + \text{Deposits in Transit} - \text{Outstanding Payments}$$

$$\text{Reconciliation Difference} = \text{Adjusted Bank Balance} - \text{Book Closing Balance}$$

## Components
- **Statement Closing Balance:** Entered from the bank statement as of `statementEndDate`.
- **Book Closing Balance:** Computed directly from posted `journal_lines` on `bankAccount.linkedAccountId` up to `statementEndDate` (`Debit - Credit`).
- **Deposits in Transit:** Positive sum of unmatched posted GL inflows (`Debit > Credit`) up to `statementEndDate`.
- **Outstanding Payments:** Positive sum of unmatched posted GL outflows (`Credit > Debit`) up to `statementEndDate`.
- **Completion Gate:** `isBalanced` is `true` if and only if `Reconciliation Difference == 0.0000`.
