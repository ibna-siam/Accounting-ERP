# Expense Categories & Policies

## 1. Expense Categories (`expense_categories`)

Each company configures its own expense categories mapped to active, postable `EXPENSE` accounts in the Chart of Accounts:
- Company-unique `code` and `name`.
- `default_expense_account_id` (validated as `category = 'EXPENSE'`, `status = 'ACTIVE'`, `is_postable = true`).
- Optional `default_tax_code_id` (validated against the company's Phase 17 `tax_codes`).
- `tax_treatment` (`EXCLUSIVE`, `INCLUSIVE`, `EXEMPT`).
- `requires_receipt`, `requires_approval`, optional `max_claim_amount`, and `enforce_budget_control`.
- `status` (`ACTIVE` | `ARCHIVED`).

## 2. Expense Policies (`expense_policies`)

No country-specific statutory limits or rates are hardcoded. Companies explicitly define:
- `max_single_expense_amount` and `max_claim_total_amount`.
- `receipt_required_above_amount` and `submission_deadline_days`.
- `manager_approval_threshold` and `finance_approval_threshold`.
- Optional `mileage_rate_per_unit` (`KM` or `MILE`) and `per_diem_daily_rate`.
- `allowed_category_ids` JSON array.
- `allow_policy_exceptions` (when `true`, submissions violating policy rules require a mandatory `policy_exception_reason`).
