# Project Context

**Project Name:** Cloud Accounting ERP  
**Current Phase:** Consolidated Phase 20 Complete (141 Live `public` Tables, 18/18 Test Suites Passing, 168 Routes Built)  
**Last Updated:** 2026-12-27  

---

## 1. Purpose & Scope

Independent, production-oriented Cloud Accounting ERP inspired by QuickBooks Online and Xero, built around an immutable double-entry General Ledger, deterministic automation, and strict multi-tenant isolation.

## 2. Finalized Technology Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, Custom Reusable Component Architecture, Recharts, Lucide Icons
- **State Management:** Zustand (local grid/form state), TanStack Query (server cache & mutations)
- **Backend:** Next.js Server Actions & Route Handlers, Modular Monolith (`src/modules/*`), Zod validation
- **Database & ORM:** Neon PostgreSQL, Drizzle ORM, Drizzle Kit, SQL migrations
- **Object Storage:** Neon Object Storage (native S3-compatible branch-aware private buckets via `@aws-sdk/client-s3` with `forcePathStyle: true`)
- **Authentication & RBAC:** Better Auth + Organization & Company-level Custom RBAC
- **Background Processing:** Redis, BullMQ, dedicated worker service (Railway or Render)
- **Deployment:** Vercel (web/API) + Railway or Render (BullMQ workers)

## 3. Core Architectural Decisions & Constraints

1. **Modular Monolith (25 Modules):** Strict domain boundaries under `src/modules/`; cross-module writes go through exported service APIs.
2. **Single GL Write Boundary:** `AccountingPostingService` is the sole writer to `journal_entries` and `journal_lines`.
3. **Immutable Posted Ledger:** Posted ledger rows are append-only; corrections use linked reversing/adjusting entries.
4. **System Control Account Protection:** Direct manual journals to A/R, A/P, Bank, and Inventory control accounts are blocked.
5. **Exact Decimal Precision:** `NUMERIC(19, 4)` for money and `NUMERIC(20, 8)` for FX rates/unit costs; zero floating-point money math.
6. **Two-Level Multi-Tenancy:** `Organization` (practice/billing) → `Company` (legal accounting entity with isolated COA, Ledger, and Lock Dates).
7. **Neon-First Storage:** Binary files stored in private Neon Object Storage buckets; relational metadata in PostgreSQL `documents` table.
8. **Two-Tier Period Locking:** Soft Lock Date (non-admins blocked) and Hard Lock Date (all users blocked).
9. **Strict AI Exclusion:** Zero LLMs, AI chatbots, AI categorization, AI OCR, or AI insights anywhere in the product.
10. **Phase 1 Scope:** Architecture and documentation only; zero database objects, migrations, or application code created.

## 4. Reference Documentation

- **Product & Handoff:** [PRD.md](file:///d:/Project/Accounting%20ERP/PRD.md), [DEVELOPMENT_LOG.md](file:///d:/Project/Accounting%20ERP/DEVELOPMENT_LOG.md), [CURRENT_HANDOFF.md](file:///d:/Project/Accounting%20ERP/CURRENT_HANDOFF.md)
- **Phase 0 Research (`docs/research/`):** [PHASE_0_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/research/PHASE_0_COMPLETION_REPORT.md)
- **Phase 1 Architecture (`docs/architecture/`):**
  - [SYSTEM_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/SYSTEM_ARCHITECTURE.md)
  - [MODULE_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/MODULE_ARCHITECTURE.md)
  - [ACCOUNTING_ENGINE_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/ACCOUNTING_ENGINE_ARCHITECTURE.md)
  - [MULTI_TENANT_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/MULTI_TENANT_ARCHITECTURE.md)
  - [DATABASE_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/DATABASE_ARCHITECTURE.md)
  - [STORAGE_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/STORAGE_ARCHITECTURE.md)
  - [API_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/API_ARCHITECTURE.md)
  - [SECURITY_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/SECURITY_ARCHITECTURE.md)
  - [TESTING_STRATEGY.md](file:///d:/Project/Accounting%20ERP/docs/architecture/TESTING_STRATEGY.md)
  - [PHASE_1_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/architecture/PHASE_1_COMPLETION_REPORT.md)
- **Phase 7 Sales & AR (`docs/sales/`):** [PHASE_7_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/sales/PHASE_7_COMPLETION_REPORT.md)
- **Phase 8 Purchases, AP & Payments (`docs/purchases/`):** [PHASE_8_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/purchases/PHASE_8_COMPLETION_REPORT.md)
- **Phase 9 Banking & Reconciliation (`docs/banking/`):** [PHASE_9_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/banking/PHASE_9_COMPLETION_REPORT.md)
- **Phase 10 Financial Reporting (`docs/reporting/`):** [PHASE_10_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/reporting/PHASE_10_COMPLETION_REPORT.md)
- **Phase 11 Fixed Assets (`docs/fixed-assets/`):** [PHASE_11_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/fixed-assets/PHASE_11_COMPLETION_REPORT.md)
- **Phase 12 Budgeting & Controls (`docs/budgets/`):** [PHASE_12_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/budgets/PHASE_12_COMPLETION_REPORT.md)
- **Phase 13 Inventory & Cost Accounting (`docs/inventory/`):** [PHASE_13_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/inventory/PHASE_13_COMPLETION_REPORT.md)
- **Phase 14 Procurement & Purchase Orders (`docs/procurement/`):** [PHASE_14_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/procurement/PHASE_14_COMPLETION_REPORT.md)
- **Phase 15 Sales Orders & Order Fulfillment (`docs/sales-orders/`):** [PHASE_15_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/sales-orders/PHASE_15_COMPLETION_REPORT.md)
- **Phase 16 Customer Returns & Refund Management (`docs/sales-returns/`):** [PHASE_16_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/sales-returns/PHASE_16_COMPLETION_REPORT.md)
- **Phase 17 Tax Management, VAT/GST & Withholding Tax (`docs/tax/`):** [PHASE_17_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/tax/PHASE_17_COMPLETION_REPORT.md)
- **Phase 18 Expense Management, Reimbursements & Advances (`docs/expenses/`):** [PHASE_18_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/expenses/PHASE_18_COMPLETION_REPORT.md)
- **Consolidated Phase 19 Enterprise Finance (`docs/enterprise-finance/`):** [PHASE_19_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/enterprise-finance/PHASE_19_COMPLETION_REPORT.md)
- **Consolidated Phase 20 System Audit & Auth Repair (`docs/system-audit/`):** [PHASE_20_COMPLETION_REPORT.md](file:///d:/Project/Accounting%20ERP/docs/system-audit/PHASE_20_COMPLETION_REPORT.md)
