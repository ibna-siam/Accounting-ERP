# Expense Management Testing & Validation

## 1. Automated Vitest Coverage (`src/__tests__/expenses.test.ts`)

1. **Masking:** Verifies `maskSensitiveAccount` redacts leading bank account digits cleanly.
2. **Line Calculations & Tax Integration:** Verifies `STANDARD` (`EXCLUSIVE`, `INCLUSIVE`, partial recoverable input tax), `MILEAGE`, `PER_DIEM`, and invalid zero/negative input rejections.
3. **Policy & Duplicate Detection:** Verifies single-line limit, claim-total limit, receipt requirement, submission deadline, disallowed category warnings, and duplicate expense candidate detection (date + amount + normalized merchant).
4. **Partial Approvals & Routing:** Verifies `determineNextApprovalTarget`, pro-rata recoverable tax allocation on partial approvals, rejected line status, and overpayment rejection.
5. **Lifecycle State Machines:** Verifies allowed and forbidden transitions for both `expense_claims` and `employee_advances`.
6. **RBAC & REST API Guards:** Verifies all 21 `expenses.*` permissions exist in `PERMISSION_CATALOG` and tests `400` validation guards across all 7 `/api/expenses/*` endpoints (`GET` and `POST`, including missing `claimId` on PDF export).
