# Database Architecture (Neon PostgreSQL + Drizzle ORM)

**Phase:** Phase 1 (Conceptual Design Only — Zero DB Objects Created)  
**Date:** 2026-12-06  

---

## 1. Schema Organization & General Conventions

- **Database Engine:** Neon PostgreSQL (PostgreSQL 16/18 compatible) with **Drizzle ORM** & **Drizzle Kit** SQL migrations.
- **Primary Keys:** UUIDv7 (`uuid`, time-ordered for B-tree index locality).
- **Financial Precision:**
  - Monetary amounts: `NUMERIC(19, 4)` (supports up to 15 integer digits + 4 decimal places).
  - Exchange rates & inventory unit costs: `NUMERIC(20, 8)`.
  - Quantities: `NUMERIC(19, 4)`.
- **Timestamps:** `TIMESTAMPTZ` in UTC (`created_at`, `updated_at`).
- **Tenant Isolation:** Every company-scoped table carries `company_id UUID NOT NULL` with composite indexes leading on `(company_id, ...)`.
- **Soft-Delete / Archival:** Financial tables never use `DELETE` or `ON DELETE CASCADE`; they use `status` (`ARCHIVED`, `VOIDED`) and `ON DELETE RESTRICT`.

---

## 2. Core Table Specifications

### 2.1 `organizations`
- **Purpose:** Top-level billing and practice boundary.
- **Main Columns:** `id` (`uuid`), `name` (`text`), `slug` (`text`), `owner_user_id` (`uuid`), `created_at` (`timestamptz`).
- **PK:** `id` | **FKs:** `owner_user_id → user.id`
- **Constraints:** `UNIQUE (slug)`
- **Indexes:** `(owner_user_id)` | **Tenant Ownership:** Root Tenant

### 2.2 `companies`
- **Purpose:** Legal accounting entity owning its own COA, Ledger, Contacts, and Lock Dates.
- **Main Columns:** `id` (`uuid`), `organization_id` (`uuid`), `name` (`text`), `base_currency` (`char(3)`), `fiscal_year_start_month` (`smallint`), `soft_lock_date` (`date`), `hard_lock_date` (`date`), `inventory_costing_method` (`text`), `created_at` (`timestamptz`).
- **PK:** `id` | **FKs:** `organization_id → organizations.id`
- **Constraints:** `CHECK (fiscal_year_start_month BETWEEN 1 AND 12)`, `CHECK (hard_lock_date IS NULL OR soft_lock_date IS NULL OR hard_lock_date <= soft_lock_date)`
- **Indexes:** `(organization_id)` | **Tenant Ownership:** Organization

### 2.3 `roles`, `permissions`, `role_permissions`, `company_members`
- **Purpose:** Granular Custom RBAC and unlimited user memberships per Company.
- **Main Columns (`company_members`):** `id` (`uuid`), `company_id` (`uuid`), `user_id` (`uuid`), `role_id` (`uuid`), `status` (`text`).
- **PK:** `id` | **FKs:** `company_id → companies.id`, `user_id → user.id`, `role_id → roles.id`
- **Constraints:** `UNIQUE (company_id, user_id)`
- **Indexes:** `(company_id, user_id)`, `(user_id)` | **Tenant Ownership:** Company

### 2.4 `accounts` (Chart of Accounts)
- **Purpose:** Hierarchical Chart of Accounts per Company.
- **Main Columns:** `id` (`uuid`), `company_id` (`uuid`), `code` (`varchar(32)`), `name` (`text`), `account_class` (`text`: ASSET, CONTRA_ASSET, LIABILITY, EQUITY, CONTRA_EQUITY, REVENUE, COGS, EXPENSE), `normal_balance` (`text`: DEBIT/CREDIT), `parent_account_id` (`uuid`), `is_system_control` (`boolean`), `system_code` (`text`), `default_tax_rate_id` (`uuid`), `status` (`text`: ACTIVE/ARCHIVED).
- **PK:** `id` | **FKs:** `company_id → companies.id`, `parent_account_id → accounts.id`
- **Constraints:** `UNIQUE (company_id, code)`, `UNIQUE (company_id, system_code)` (where not null)
- **Indexes:** `(company_id, account_class)`, `(company_id, status)` | **Tenant Ownership:** Company

### 2.5 `journal_entries` & `journal_lines` (Authoritative General Ledger)
- **Purpose:** Immutable double-entry General Ledger.
- **Main Columns (`journal_entries`):** `id` (`uuid`), `company_id` (`uuid`), `entry_number` (`bigint`), `entry_type` (`text`: SYSTEM, MANUAL, ADJUSTING, REVERSING, OPENING), `posting_date` (`date`), `description` (`text`), `source_module` (`text`), `source_document_id` (`uuid`), `status` (`text`: DRAFT, POSTED), `idempotency_key` (`text`), `reverses_journal_entry_id` (`uuid`), `reversed_by_journal_entry_id` (`uuid`), `auto_reverse_date` (`date`), `posted_by_user_id` (`uuid`), `posted_at` (`timestamptz`).
- **Main Columns (`journal_lines`):** `id` (`uuid`), `company_id` (`uuid`), `journal_entry_id` (`uuid`), `line_number` (`int`), `account_id` (`uuid`), `contact_id` (`uuid`), `currency_code` (`char(3)`), `exchange_rate` (`numeric(20,8)`), `debit_amount` (`numeric(19,4)`), `credit_amount` (`numeric(19,4)`), `base_debit_amount` (`numeric(19,4)`), `base_credit_amount` (`numeric(19,4)`), `tax_rate_id` (`uuid`), `project_id` (`uuid`), `tracking_json` (`jsonb`), `is_reconciled` (`boolean`).
- **PKs:** `id` | **FKs:** `journal_entry_id → journal_entries.id`, `account_id → accounts.id`, `company_id → companies.id`
- **Constraints:** `UNIQUE (company_id, entry_number)`, `UNIQUE (company_id, idempotency_key)`, `CHECK (debit_amount >= 0 AND credit_amount >= 0)`, `CHECK (NOT (debit_amount > 0 AND credit_amount > 0))`
- **Indexes:** `(company_id, posting_date)`, `(company_id, account_id, posting_date)`, `(journal_entry_id)` | **Tenant Ownership:** Company

### 2.6 `contacts` (Unified Customers & Vendors)
- **Purpose:** Single counterparty directory supporting Customer and Vendor roles.
- **Main Columns:** `id` (`uuid`), `company_id` (`uuid`), `name` (`text`), `email` (`text`), `is_customer` (`boolean`), `is_vendor` (`boolean`), `currency_code` (`char(3)`), `tax_id` (`text`), `payment_terms_days` (`int`), `status` (`text`).
- **PK:** `id` | **FKs:** `company_id → companies.id`
- **Indexes:** `(company_id, is_customer)`, `(company_id, is_vendor)`, `(company_id, name)` | **Tenant Ownership:** Company

### 2.7 `invoices`, `invoice_lines`, `bills`, `bill_lines`, `payments`, `payment_allocations`
- **Purpose:** Operational A/R and A/P documents and settlement allocations.
- **Main Columns (`invoices` / `bills`):** `id` (`uuid`), `company_id` (`uuid`), `contact_id` (`uuid`), `document_number` (`text`), `issue_date` (`date`), `due_date` (`date`), `currency_code` (`char(3)`), `exchange_rate` (`numeric(20,8)`), `subtotal` (`numeric(19,4)`), `tax_total` (`numeric(19,4)`), `total` (`numeric(19,4)`), `amount_paid` (`numeric(19,4)`), `status` (`text`: DRAFT, AWAITING_APPROVAL, POSTED, PARTIALLY_PAID, PAID, VOIDED), `journal_entry_id` (`uuid`).
- **Constraints:** `UNIQUE (company_id, document_number)` (for invoices), `CHECK (total >= 0)`
- **Indexes:** `(company_id, status, due_date)`, `(company_id, contact_id)` | **Tenant Ownership:** Company

### 2.8 `bank_accounts`, `bank_feed_lines`, `bank_rules`, `reconciliation_sessions`
- **Purpose:** Bank/card accounts, imported statement lines, deterministic rules, and reconciliation state.
- **Main Columns (`bank_feed_lines`):** `id` (`uuid`), `company_id` (`uuid`), `bank_account_id` (`uuid`), `posted_date` (`date`), `description` (`text`), `amount` (`numeric(19,4)`), `external_fitid` (`text`), `status` (`text`: UNRECONCILED, RECONCILED, EXCLUDED), `matched_journal_line_id` (`uuid`).
- **Constraints:** `UNIQUE (bank_account_id, external_fitid)` (prevents duplicate OFX/CSV imports)
- **Indexes:** `(company_id, bank_account_id, status, posted_date)` | **Tenant Ownership:** Company

### 2.9 `documents` (Neon Object Storage Metadata)
- **Purpose:** Relational metadata for files stored in Neon Object Storage.
- **Main Columns:** `id` (`uuid`), `organization_id` (`uuid`), `company_id` (`uuid`), `bucket_name` (`text`), `object_key` (`text`), `file_name` (`text`), `mime_type` (`text`), `size_bytes` (`bigint`), `sha256` (`char(64)`), `entity_type` (`text`), `entity_id` (`uuid`), `uploaded_by_user_id` (`uuid`), `status` (`text`: PENDING, ACTIVE, ARCHIVED), `created_at` (`timestamptz`).
- **Constraints:** `UNIQUE (bucket_name, object_key)`
- **Indexes:** `(company_id, entity_type, entity_id)` | **Tenant Ownership:** Company

### 2.10 `audit_logs` (Immutable Append-Only)
- **Purpose:** Forensic audit trail for all financial, RBAC, and configuration events.
- **Main Columns:** `id` (`uuid`), `organization_id` (`uuid`), `company_id` (`uuid`), `actor_user_id` (`uuid`), `action` (`text`), `entity_type` (`text`), `entity_id` (`uuid`), `before_state` (`jsonb`), `after_state` (`jsonb`), `ip_address` (`inet`), `created_at` (`timestamptz`).
- **Indexes:** `(company_id, created_at DESC)`, `(company_id, entity_type, entity_id)` | **Tenant Ownership:** Company / Org

---

## 3. Transaction Boundaries & Migration Strategy

- **Atomic Boundaries:** Every state change that affects financial balances wraps document update + `AccountingPostingService.post()` + `audit_logs` insert in a single `db.transaction()`.
- **Migration Strategy:** Schema defined in TypeScript (`src/shared/db/schema/*.ts`) → versioned SQL migrations generated via `drizzle-kit generate` → reviewed in PRs → applied via `drizzle-kit migrate` on Neon branches (dev/preview branches before `production`).
