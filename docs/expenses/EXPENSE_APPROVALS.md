# Expense Approvals & Governance

## 1. Multi-Stage Review

- **Manager Review (`MANAGER_REVIEW`):** Default first gate when `expense_settings.require_manager_review = true`.
- **Finance Review (`FINANCE_REVIEW`):** Triggered when `require_finance_review = true` and approved amount meets or exceeds `finance_review_threshold`.
- **Partial Approval:** Reviewers can supply per-line `approvedAmount` (`0 <= approvedAmount <= totalAmount`). Rejected lines receive `lineStatus = "REJECTED"`; partially approved lines pro-rate recoverable/non-recoverable input tax using `decimal.js`.
- **Mandatory Rejection Reason:** Rejections require at least 3 characters and record an entry in `expense_claim_approvals`.

## 2. Separation of Duties

By default (`allow_self_approval = false`), claimants cannot approve or reject their own expense claims (`claim.createdByUserId === actorUserId || emp.userId === actorUserId`). All transitions are verified server-side.
