# Phase 12: Budget Data Model

**Schema File:** `src/lib/db/schema/budgets.ts`  
**Local Migration:** `drizzle/migrations/0007_optimal_molten_man.sql` (Additive-only, 4 new tables, 14 FKs, 6 indexes; **NOT yet applied to live Neon**)

---

## 1. Entity Overview

| Table | Purpose | Key Constraints |
| --- | --- | --- |
| `budget_settings` | Company-scoped budgeting defaults, thresholds, control policy, and sequence counter | Unique `(company_id)` (`budget_settings_company_idx`) |
| `budgets` | Budget headers with version, scenario, fiscal period range, and approval/publication audit trail | Unique `(company_id, budget_code)` (`budgets_company_code_idx`) |
| `budget_lines` | Account-, period-, and department-level budgeted amounts with allocation metadata | Unique `(budget_id, account_id, period_key, department)` (`budget_lines_unique_dim_idx`) |
| `budget_control_overrides` | Immutable audit ledger of authorized budget-control overrides during operational postings (e.g., Supplier Bill issuance) | Indexed on `(company_id, budget_id)` (`budget_control_overrides_company_idx`) |

---

## 2. Table Specifications

### `budget_settings`
- `id` (`uuid`, PK)
- `company_id` (`uuid`, FK → `companies.id`, `ON DELETE CASCADE`, unique)
- `default_frequency` (`text`, default `'MONTHLY'`): `MONTHLY` | `ANNUAL`
- `warning_threshold_percent` (`numeric(7, 4)`, default `'80.0000'`)
- `critical_threshold_percent` (`numeric(7, 4)`, default `'95.0000'`)
- `control_mode` (`text`, default `'WARNING'`): `INFORMATIONAL` | `WARNING` | `CRITICAL` | `BLOCKING`
- `require_approval` (`boolean`, default `true`)
- `allow_self_approval` (`boolean`, default `false`)
- `budget_prefix` (`text`, default `'BUD-'`)
- `next_budget_number` (`integer`, default `1`)
- `updated_by_user_id` (`text`, FK → `user.id`, `ON DELETE SET NULL`, nullable)
- `updated_at` (`timestamp`, default `now()`)

### `budgets`
- `id` (`uuid`, PK)
- `company_id` (`uuid`, FK → `companies.id`, `ON DELETE CASCADE`)
- `budget_code` (`text`, not null)
- `name` (`text`, not null)
- `description` (`text`, nullable)
- `fiscal_year` (`integer`, not null)
- `start_date`, `end_date` (`date`, not null)
- `budget_type` (`text`, default `'OPERATING'`): `OPERATING` | `CAPITAL` | `CASH_FLOW`
- `scenario` (`text`, default `'ORIGINAL'`): `ORIGINAL` | `REVISED` | `FORECAST` | `OPTIMISTIC` | `CONSERVATIVE`
- `version_number` (`integer`, default `1`)
- `parent_budget_id` (`uuid`, nullable self-reference to prior version)
- `status` (`text`, default `'DRAFT'`): `DRAFT` | `SUBMITTED` | `APPROVED` | `PUBLISHED` | `REJECTED` | `ARCHIVED`
- `currency_code` (`text`, default `'USD'`)
- `total_budget_amount` (`numeric(19, 4)`, default `'0.0000'`)
- `revision_reason`, `rejection_reason` (`text`, nullable)
- `created_by_user_id` (`text`, FK → `user.id`, `ON DELETE RESTRICT`, not null)
- `submitted_by_user_id`, `approved_by_user_id`, `published_by_user_id` (`text`, FK → `user.id`, `ON DELETE SET NULL`, nullable)
- `submitted_at`, `approved_at`, `published_at`, `created_at`, `updated_at` (`timestamp`)

### `budget_lines`
- `id` (`uuid`, PK)
- `company_id` (`uuid`, FK → `companies.id`, `ON DELETE CASCADE`)
- `budget_id` (`uuid`, FK → `budgets.id`, `ON DELETE CASCADE`)
- `account_id` (`uuid`, FK → `accounts.id`, `ON DELETE RESTRICT`)
- `period_key` (`text`, not null — e.g. `2026-01`)
- `department` (`text`, default `''`, not null — optional tracking dimension)
- `budget_amount` (`numeric(19, 4)`, default `'0.0000'`, not null)
- `allocation_method` (`text`, default `'MANUAL'`): `MANUAL` | `EQUAL` | `PERCENTAGE` | `WEIGHTED` | `CSV_IMPORT`
- `description`, `notes` (`text`, nullable)
- `created_at`, `updated_at` (`timestamp`)

### `budget_control_overrides`
- `id` (`uuid`, PK)
- `company_id` (`uuid`, FK → `companies.id`, `ON DELETE CASCADE`)
- `budget_id` (`uuid`, FK → `budgets.id`, `ON DELETE RESTRICT`)
- `account_id` (`uuid`, FK → `accounts.id`, `ON DELETE RESTRICT`)
- `period_key` (`text`, not null)
- `source_type` (`text`, not null — e.g. `SUPPLIER_BILL`)
- `source_id` (`uuid`, not null)
- `requested_amount` (`numeric(19, 4)`, not null)
- `projected_utilization_percent` (`numeric(9, 4)`, not null)
- `reason` (`text`, not null)
- `overridden_by_user_id` (`text`, FK → `user.id`, `ON DELETE RESTRICT`, not null)
- `created_at` (`timestamp`, default `now()`)

---

## 3. Migration Safety Summary

- Migration `drizzle/migrations/0007_optimal_molten_man.sql` is **strictly additive**: 4 `CREATE TABLE` statements, 14 `ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY` statements, and 6 `CREATE [UNIQUE] INDEX` statements.
- Zero existing tables, columns, triggers, or data are modified or dropped.
- Brings total schema count from 57 live tables to **61 tables** once explicitly approved and applied.
