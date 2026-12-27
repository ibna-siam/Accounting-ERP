# Technical Architecture Recommendations

**Research Phase:** Phase 0  
**Date:** 2026-12-06  

---

## 1. Approved Technology Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Framework & UI** | Next.js (App Router), React, TypeScript | Full-stack modular monolith, RSC + Server Actions / Route Handlers |
| **Styling & Charts** | Tailwind CSS, Recharts | Design system, responsive grids, financial & cash-flow charts |
| **Validation & State** | Zod, Zustand, TanStack Query | Runtime schema validation, local UI/grid state, server cache & mutations |
| **Database & ORM** | Neon PostgreSQL, Drizzle ORM | ACID transactions, `NUMERIC` fixed-point math, type-safe SQL |
| **Authentication** | Better Auth | Session management, MFA, organization/multi-tenant memberships |
| **Cache & Queues** | Redis, BullMQ | Rate limiting, session/report caching, async jobs (recurring, depreciation, imports) |
| **File Storage** | S3-compatible storage | Presigned uploads for receipts, bill PDFs, bank statements, exports |
| **Hosting** | Vercel (Web/API) + Railway or Render (BullMQ Workers) | Serverless web tier + persistent worker process for background queues |

*(No alternative technologies introduced; stack adheres 100% to project requirements.)*

---

## 2. Modular Monolith Architecture

Structure the Next.js codebase around strict domain module boundaries under `src/modules/` so business logic, posting rules, and Drizzle queries are isolated from UI components:

```text
src/
  app/                    # Next.js App Router pages, layouts, API route handlers
  modules/
    auth/                 # Better Auth config, session helpers, org membership
    organizations/        # Org settings, fiscal year, currencies, lock dates, RBAC
    accounting/           # COA, Posting Engine, JournalEntry, Reversals, Period Close
    contacts/             # Unified Customers & Vendors directory
    sales/                # Quotes, Invoices, Credit Notes, Customer Payments, A/R
    purchases/            # Purchase Orders, Bills, Vendor Credits, Bill Payments, A/P
    banking/              # Bank Accounts, Bank Feeds, Rules, Matching, Reconciliation
    inventory/            # Items, Weighted Avg / FIFO Cost Layers, Adjustments
    fixed-assets/         # Asset Register, Depreciation Runs & Rollback
    tax/                  # Tax Rates, Components, Tax Control Posting
    reporting/            # Trial Balance, P&L, Balance Sheet, Cash Flow, Aging
    projects/             # Projects, Tasks, Time Entries, Budgets
    audit/                # Immutable append-only AuditLog service
  shared/
    db/                   # Drizzle client, schema index, transaction helper
    decimal/              # Fixed-point decimal math utilities (no float arithmetic)
    storage/              # S3 presigned URL & attachment helpers
    queue/                # BullMQ queue definitions & job contracts
```

---

## 3. Multi-Tenancy, Isolation & RBAC

- **Shared Database, Strict `organizationId` Isolation:** Every tenant-scoped table includes a non-null `organizationId` foreign key indexed as the leading column of composite indexes `(organization_id, ...)`.
- **Tenant Context Enforcement:** Every server action / API route resolves `(userId, organizationId)` from the authenticated Better Auth session + active organization membership, verifying RBAC permissions before touching any domain service.
- **PostgreSQL Row-Level Security (Defense in Depth - Open Decision):** Evaluate enabling RLS policies alongside application-level `organizationId` scoping in Phase 1.
- **Granular Custom RBAC:** Model `Role`, `Permission` (e.g., `invoice:create`, `invoice:approve`, `journal:post`, `period:lock`, `report:view`), and `OrgMembership` supporting unlimited users per organization.

---

## 4. Accounting Engine & Data Integrity Guarantees

1. **Single Atomic Posting Service (`AccountingPostingService`):**
   - Operational modules (`sales`, `purchases`, `banking`, `fixed-assets`, `inventory`) **never** insert directly into `journal_entries` / `journal_lines`. They call `AccountingPostingService.post(tx, command)` inside a Drizzle `db.transaction(...)`.
2. **Pre-Commit Invariants:**
   - Verify `organizationId` consistency across all referenced accounts and dimensions.
   - Verify `postingDate` against `softLockDate` (non-admin) and `hardLockDate` (all users).
   - Verify `SUM(baseDebitAmount) === SUM(baseCreditAmount)` using exact decimal arithmetic.
   - Verify `isSystemControl` guardrails (block direct manual journals to A/R, A/P, Bank, Inventory).
3. **Immutable Posted Ledger:**
   - Database-level or service-level prohibition on `UPDATE`/`DELETE` of posted `journal_entries` and `journal_lines`. Corrections occur strictly via linked reversing or adjusting entries.
4. **Idempotency Keys:**
   - Every posting command, payment, and background job (e.g., recurring invoice generation, bank feed import) carries an `idempotencyKey` to prevent duplicate ledger postings on retries.
5. **Comprehensive Append-Only Audit Log:**
   - All financial mutations, approvals, voids, period locks, and RBAC/settings changes write an immutable `audit_logs` record within the same database transaction.

---

## 5. Background Processing (Redis + BullMQ on Railway/Render)

Offload long-running or scheduled deterministic workloads from Vercel serverless functions to dedicated BullMQ workers:
- **Recurring Transactions:** Daily cron scanning `recurring_schedules` (Invoices, Bills, Auto-Reversing Journals).
- **Bank Feed & Statement Imports:** Parsing large CSV/OFX/QIF files and running deterministic **Bank Rules** matching.
- **Depreciation & FX Revaluation Batches:** Generating period depreciation or unrealized FX journals for large asset/ledger sets.
- **Report Exports & Scheduled Emails:** Generating large PDF/Excel General Ledger exports to S3 and emailing scheduled reports.

---

## 6. Security & Compliance Baseline

- **No AI/LLM Integrations:** Zero external AI APIs; all automation is deterministic.
- **Input Validation:** Strict Zod schemas at all API/Server Action boundaries.
- **Financial Precision:** `NUMERIC(19, 4)` for ledger amounts, `NUMERIC(20, 8)` for exchange rates and unit costs.
- **Document Storage:** Private S3 bucket with short-lived presigned URLs, MIME/size validation, and organization-prefixed keys.
