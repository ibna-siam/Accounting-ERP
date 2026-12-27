# Employee Expense Profiles

## 1. Design Boundary

`employee_expense_profiles` is a **minimal, expense-scoped claimant profile**—not a full HR or payroll system. It never duplicates Better Auth `user` records.

## 2. Capabilities

- **Linked Users:** Optional `user_id` links an employee profile to an existing Better Auth account for self-service claims (`expenses.claims.view_own`).
- **Non-Login Staff:** `user_id` may be `null` so finance staff can record claims/advances on behalf of employees without application logins.
- **Optional Contact Link:** `contact_id` optionally links to Phase 6 `contacts` within the same company.
- **Identifiers & Dimensions:** Company-unique `employee_number`, `display_name`, `job_title`, `department_code`, `cost_center_code`, `manager_user_id`, and `default_currency`.
- **Sensitive Bank Details:** `bank_account_number` is stripped from API read responses and returned only as `maskedBankAccountNumber` (trailing 4 digits visible via `maskSensitiveAccount`).
- **Lifecycle:** `ACTIVE` / `INACTIVE` toggling via `toggle_profile_status` (`expenses.profiles.manage`). Inactive profiles cannot submit new claims or advance requests.
