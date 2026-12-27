# Expense Management REST API Reference

All endpoints enforce company isolation, Zod validation, and correlation-ID error responses.

| Endpoint | Method | Action / Query | Required Permission |
|---|---|---|---|
| `/api/expenses/configuration` | `GET` | Settings, profiles (masked bank #), categories, policies | `expenses.view` |
| `/api/expenses/configuration` | `POST` | `update_settings`, `create_policy` | `expenses.policies.manage` |
| `/api/expenses/configuration` | `POST` | `create_profile`, `toggle_profile_status` | `expenses.profiles.manage` |
| `/api/expenses/configuration` | `POST` | `create_category` | `expenses.categories.manage` |
| `/api/expenses/claims` | `GET` | List claims (employee-isolated unless `view_all`) | `expenses.claims.view_own` / `view_all` |
| `/api/expenses/claims` | `POST` | Create claim draft (`STANDARD`, `MILEAGE`, `PER_DIEM`) | `expenses.claims.create` |
| `/api/expenses/claims/[id]` | `GET` | Claim detail, lines, approvals, receipts | `expenses.claims.view_own` / `view_all` |
| `/api/expenses/claims/[id]` | `POST` | `submit` | `expenses.claims.submit` |
| `/api/expenses/claims/[id]` | `POST` | `withdraw`, `cancel` | `expenses.claims.withdraw` |
| `/api/expenses/claims/[id]` | `POST` | `approve` (full or partial line approvals) | `expenses.claims.approve` |
| `/api/expenses/claims/[id]` | `POST` | `reject` (mandatory reason) | `expenses.claims.reject` |
| `/api/expenses/claims/[id]` | `POST` | `post`, `reverse` | `expenses.claims.post` |
| `/api/expenses/receipts` | `GET` | Presigned private download URL | `expenses.claims.view_own` / `view_all` |
| `/api/expenses/receipts` | `POST` | Register receipt & presigned upload URL | `expenses.claims.edit` |
| `/api/expenses/advances` | `GET` | List employee advances | `expenses.advances.manage` |
| `/api/expenses/advances` | `POST` | `request`, `submit`, `cancel` | `expenses.advances.manage` |
| `/api/expenses/advances` | `POST` | `approve`, `reject` | `expenses.advances.approve` |
| `/api/expenses/advances` | `POST` | `disburse` | `expenses.advances.disburse` |
| `/api/expenses/advances` | `POST` | `settle` (`CLAIM_SETTLEMENT` / `CASH_RETURN`) | `expenses.advances.settle` |
| `/api/expenses/reimbursements` | `GET` | List reimbursements (employee-isolated) | `view_all` / `process` / `view_own` |
| `/api/expenses/reimbursements` | `POST` | `process` (full/partial/multi-claim) | `expenses.reimbursements.process` |
| `/api/expenses/reimbursements` | `POST` | `reverse` | `expenses.reimbursements.reverse` |
| `/api/expenses/reports` | `GET` | `format=json` reports & GL reconciliation | `expenses.reports.view` |
| `/api/expenses/reports` | `GET` | `format=csv` or `format=pdf&claimId=<uuid>` | `expenses.reports.export` |
