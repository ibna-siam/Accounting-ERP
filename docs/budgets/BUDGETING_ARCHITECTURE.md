# Phase 12: Budgeting Architecture

**Project:** Cloud Accounting ERP  
**Module:** Budgeting, Budget Controls & Budget-versus-Actual Analysis  
**Status:** Implemented (Local Migration Pending Explicit Approval)

---

## 1. Architectural Principles

1. **Company-Scoped Multi-Tenancy:** Every budget setting, budget header, budget line, and budget control override is strictly scoped to `company_id` within an organization. Cross-company account references are rejected at both service and database boundaries.
2. **General Ledger as Single Source of Truth:** Actuals in Budget-versus-Actual (BvA) reports and budget-control utilization checks are derived strictly from posted General Ledger entries (`journal_entries.status IN ('POSTED', 'REVERSED')`) via `journal_lines`. Draft, voided, or unposted operational documents never affect financial actuals.
3. **Zero Floating-Point Financial Arithmetic:** All monetary amounts, allocations, variance calculations, percentages, and threshold checks use `decimal.js` (`Decimal`) and PostgreSQL `NUMERIC(19, 4)`.
4. **Immutable Published Baselines:** Once a budget transitions to `PUBLISHED`, its lines cannot be silently overwritten. Changes require creating a new `REVISED` version referencing `previous_version_id`, preserving the original baseline for audit and comparison.
5. **Zero AI / LLM Features:** All budget allocations, variance analyses, threshold alerts, and spending controls are 100% deterministic and rule-based.

---

## 2. Module Boundaries

| Layer | Files | Responsibility |
| --- | --- | --- |
| **Schema & Relations** | `src/lib/db/schema/budgets.ts`, `src/lib/db/relations.ts` | 4 normalized tables (`budget_settings`, `budgets`, `budget_lines`, `budget_control_overrides`) + relational metadata |
| **Pure Calculation Engine** | `src/server/budgets/calculations.ts` | Fiscal period generation, equal/percentage/weight allocations with exact rounding reconciliation, lifecycle state machine, INCOME/EXPENSE variance math, CSV parser |
| **Control & Settings Engine** | `src/server/budgets/control-service.ts` | Company budget settings, sequential budget numbering, spending-control evaluation against published budgets + posted GL actuals, audited override recording |
| **Core Budget & Reporting Service** | `src/server/budgets/service.ts` | Budget CRUD, line upserts, annual allocation application, lifecycle transitions (with separation of duties), versioning/revisions, CSV import, version comparison, ledger-derived BvA report |
| **Purchasing Integration** | `src/server/purchases/bills-service.ts` | Posting-time budget control re-validation inside `issueSupplierBill()` with blocking/warning enforcement and optional audited override |
| **RBAC Catalog** | `src/server/rbac/permissions.ts` | 17 granular `budgets.*` permissions mapped to system roles |
| **REST API Layer** | `src/app/api/budgets/**` | 6 route handlers with Zod validation, tenant guards, and RBAC checks |
| **UI Workspace** | `src/app/budgets/**` | 4 App Router pages preserving the approved Phase 2 Soft-Elevated Indigo design |

---

## 3. Dimension & Fiscal Calendar Integration

- **Fiscal Calendar:** Budgets align with the company's existing `accounting_periods` and fiscal year boundaries (`fiscalYear`, `startDate`, `endDate`). Period keys use canonical `YYYY-MM` formatting.
- **Tracking Dimensions:** Because the current ERP schema does not yet define separate `departments` or `cost_centers` master tables, `budget_lines` stores normalized optional string keys (`department_key`, `cost_center_key`, `location_key`) defaulting to `""` to participate cleanly in the unique constraint `(budget_id, account_id, period_key, department_key, cost_center_key, location_key)` without NULL uniqueness pitfalls in PostgreSQL.
- **No Fabricated Commitments:** Purchase Orders are not yet implemented as a ledger-backed commitment module; therefore, budget control utilization strictly evaluates **Posted GL Actuals + Current Transaction Amount** and explicitly documents commitment tracking as deferred to a future Purchasing/PO phase.
