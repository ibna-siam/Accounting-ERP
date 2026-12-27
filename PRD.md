# Product Requirements Document (PRD): Cloud Accounting ERP

**Document Status:** Phase 1 Finalized (Architecture & Specification)  
**Last Updated:** 2026-12-06  
**Priority Legend:**
- **P0 (Essential):** Core accounting, security, and MVP operational ledger.
- **P1 (High Priority):** Full daily bookkeeping, banking, tax, and standard reporting.
- **P2 (Medium Priority):** Advanced ERP modules (Inventory, Fixed Assets, Multi-Currency, Budgets, Projects).
- **P3 (Future Enhancement):** Statutory Payroll, Multi-Company Consolidation, External API/Webhooks.

---

## 1. Product Vision

Build an independent, production-oriented **Cloud Accounting ERP** inspired by QuickBooks Online and Xero. The platform unifies Xero's clean minimalist UX, side-by-side bank reconciliation, Cash Coding, unified Contacts, Draft-to-Approved lifecycle, and native Fixed Asset Register with QuickBooks Online's deep reporting, flexible multi-dimension segmentation, Undeposited Funds batching, granular Custom RBAC, and centralized Audit Log—all backed by an immutable double-entry ledger on Neon PostgreSQL and Neon Object Storage, with **zero AI features**.

---

## 2. Target Users

- **Small & Medium-Sized Businesses (SMBs):** Service businesses, agencies, retail/wholesale operators, and growing multi-department companies.
- **Professional Accountants, Bookkeepers & Accounting Firms:** Practitioners managing multiple client organizations and companies requiring strict period controls, audit trails, and keyboard-first efficiency.

---

## 3. User Personas

| Persona | Primary Goals | Key Pain Points Solved |
| :--- | :--- | :--- |
| **Business Owner / Founder** | Real-time cash position, P&L, Balance Sheet, invoicing, bill approvals | Cluttered dashboards, unclear cash vs. accrual profit, per-seat pricing penalties |
| **Bookkeeper / Staff Accountant** | High-speed bank reconciliation, Cash Coding, bill/invoice entry, tax tracking | Slow multi-screen workflows, duplicate customer/vendor records, manual repetitive coding |
| **Controller / External CPA** | Immutable GL, two-tier Lock Dates, auto-reversing journals, Fixed Asset rollback, audit log | Accidental backdated edits, manual journals corrupting A/R or A/P control accounts |

---

## 4. Business Objectives

1. **Accounting Correctness:** 100% of posted financial transactions generate balanced, immutable double-entry `JournalEntry` records.
2. **Operational Efficiency:** Keyboard-first line-item entry, `/` global search, Cash Coding bulk grid, and deterministic Bank Rules.
3. **Multi-Tenant & Multi-Entity Scale:** Seamless switching across Organizations and Companies with strict tenant isolation and unlimited users per organization.
4. **Zero AI Dependency:** Deterministic rules, mathematical formulas, and scheduled jobs only—predictable, auditable, and explainable.

---

## 5. Product Scope (Phased Roadmap)

- **Phase 2 (Implementation Foundation & Core Accounting):** Auth, Multi-Tenancy (Organizations & Companies), Custom RBAC, Chart of Accounts, Double-Entry Posting Engine, Manual & Auto-Reversing Journals, Two-Tier Lock Dates, Opening Balances, Audit Log.
- **Phase 3 (Core Operations & Banking):** Unified Contacts, Quotes, Invoices, Recurring Invoices, Credit Notes, Customer Payments, Undeposited Funds & Bank Deposits, Purchase Orders, Bills, Vendor Credits, Bill/Batch Payments, Bank Feeds/CSV/OFX Imports, Bank Rules, Side-by-Side Reconciliation, Cash Coding, Tax/VAT, Core Financial Reports (with Cash/Accrual toggle), Neon Object Storage attachments & PDFs.
- **Phase 4 (Advanced ERP):** Tracked Inventory (Weighted Average + FIFO option), Fixed Assets & Depreciation/Rollback, Multi-Currency & FX Revaluation, Multi-Dimension Tracking, Budgets & Variance, Project Accounting.
- **Phase 5 (Enterprise & Ecosystem):** Statutory Payroll (or Payroll Journal API), Multi-Company Consolidation, Public API & Webhooks, Subscription/SaaS Admin.

---

## 6. Functional Requirements

### 6.1 Identity, Multi-Tenancy & Administration
- **FR-01 (P0):** Better Auth authentication (email/password, MFA, secure sessions).
- **FR-02 (P0):** Hierarchical **Organization** (billing/practice boundary) and **Company** (legal accounting entity with its own COA, fiscal year, and base currency), supporting rapid Company/Organization switching.
- **FR-03 (P0):** Unlimited users per Organization/Company with granular **Custom RBAC** (preset templates + custom permission matrices at both Organization and Company levels).

### 6.2 Accounting Core
- **FR-04 (P0):** Industry-seeded & customizable **Chart of Accounts** with unique account codes, Account Type/Sub-Type, `isSystemControl` protection, and soft-archive (never hard-delete posted accounts).
- **FR-05 (P0):** Atomic **Double-Entry Posting Engine** enforcing `SUM(baseDebit) = SUM(baseCredit)` and immutable posted `JournalEntry` / `JournalLine` records.
- **FR-06 (P0):** **Manual Journals** with strict control-account guardrails (blocking direct manual postings to A/R, A/P, Bank, Inventory), **Adjusting** flag, and native **Auto-Reversing Date**.
- **FR-07 (P0):** **Two-Tier Lock Dates**: Soft Lock Date (blocks non-admins) and Hard Lock Date (blocks all users including admins), plus Fiscal Year management.
- **FR-08 (P0):** **Opening / Conversion Balances** wizard requiring a balanced Trial Balance (with temporary suspense warning if unbalanced).
- **FR-09 (P0):** Immutable append-only **Audit Log** (global filterable view + per-transaction History & Notes).

### 6.3 Sales & Accounts Receivable
- **FR-10 (P1):** **Unified Contacts** directory (`isCustomer`, `isVendor` flags) with terms, tax IDs, and parent-child sub-contacts.
- **FR-11 (P1):** **Quotes / Estimates** (`Draft → Sent → Accepted/Declined → Invoiced`) with 1-click conversion to Invoice.
- **FR-12 (P1):** **Invoices** (`Draft → Awaiting Approval → Approved/Posted → Partially Paid/Paid → Voided`) and BullMQ-driven **Recurring Invoices**.
- **FR-13 (P1):** **Credit Notes** and **Customer Payments** supporting direct-to-bank or **Undeposited Funds** batching into **Bank Deposits**.

### 6.4 Purchases & Accounts Payable
- **FR-14 (P1):** **Purchase Orders** (`Draft → Issued → Billed/Closed`) convertible to Draft Bills.
- **FR-15 (P1):** **Bills** (`Draft → Awaiting Approval → Approved/Posted → Paid/Voided`) and direct **Expenses / Spend Money**.
- **FR-16 (P1):** **Vendor Credits**, **Bill Payments**, and **Batch Payment** bank file exports.

### 6.5 Banking & Reconciliation
- **FR-17 (P1):** Bank & Credit Card account management, CSV/OFX/QIF statement imports, and **Bank Transfers**.
- **FR-18 (P1):** Deterministic priority-ordered **Bank Rules** (exact/contains/regex/amount conditions — zero AI).
- **FR-19 (P1):** **Side-by-Side Bank Reconciliation** (Match / Create / Transfer / Discuss) and **Cash Coding** bulk spreadsheet grid.

### 6.6 Tax, Reporting & Documents
- **FR-20 (P1):** Multi-component **Tax / VAT** engine (inclusive/exclusive, compound rates) posting to Tax Control accounts + Tax Summary reports.
- **FR-21 (P1):** Real-time **Financial Reports**: Trial Balance, Profit & Loss, Balance Sheet, Cash Flow Statement (Indirect), General Ledger, A/R & A/P Aging, with runtime **Cash vs. Accrual** toggle and PDF/CSV/Excel export.
- **FR-22 (P1):** **Document Management** via **Neon Object Storage** (private buckets, presigned upload/download URLs, PDF invoice/report generation, receipt attachments).

### 6.7 Advanced ERP & Ecosystem
- **FR-23 (P2):** **Tracked Inventory** (Weighted Average Cost baseline, extensible to FIFO cost layers), auto-COGS posting, immutable stock adjustments.
- **FR-24 (P2):** **Fixed Assets Register** with Straight-Line / Diminishing Value depreciation runs, atomic period rollback, and disposals.
- **FR-25 (P2):** **Multi-Currency** transactions, FX rate history, automatic Realized & Unrealized FX Gain/Loss postings.
- **FR-26 (P2):** **Tracking Dimensions** (configurable dimensions on line items, no 2-category cap), **Budgets & Variance**, and **Project Accounting**.
- **FR-27 (P2):** Deterministic **Workflow Automation** (approval thresholds, overdue reminders) and **Notifications**.
- **FR-28 (P3):** **Statutory Payroll** (or Payroll Journal API), **Multi-Company Consolidation**, **Subscription/SaaS Admin**, and **Public API & Webhooks**.

---

## 7. Non-Functional Requirements

- **Accuracy:** Fixed-point decimal math (`NUMERIC(19, 4)` for amounts, `NUMERIC(20, 8)` for rates/unit costs). Zero floating-point arithmetic for money.
- **Reliability:** Atomic DB transactions (`db.transaction`) for all postings; idempotency keys on all mutations and background jobs.
- **Availability & Scalability:** Serverless web tier (Vercel) + persistent BullMQ workers (Railway/Render) + Neon PostgreSQL connection pooling.

---

## 8. Module Specifications

The system is decomposed into **25 cohesive domain modules** within a modular monolith. Full specifications (purpose, entities, responsibilities, dependencies, accounting impact, permissions) are defined in [MODULE_ARCHITECTURE.md](file:///d:/Project/Accounting%20ERP/docs/architecture/MODULE_ARCHITECTURE.md).

---

## 9. User Journeys

1. **Onboarding & Opening Balances:** Create Organization → Create Company (base currency, fiscal year) → Seed COA → Enter balanced Conversion Balances → Invite team with Custom RBAC.
2. **Order-to-Cash (O2C):** Create Quote → Convert to Invoice → Approve (posts A/R) → Record Payment to Undeposited Funds → Batch Bank Deposit → Match in Bank Reconciliation.
3. **Procure-to-Pay (P2P):** Issue PO → Copy to Draft Bill + attach PDF → Approve Bill (posts A/P) → Pay via Batch Payment → Match in Bank Reconciliation.
4. **Period-End Close:** Clear Cash Coding / Bank Reconciliation → Run Depreciation → Post Auto-Reversing Accruals → Verify Trial Balance & Financial Statements → Set Soft & Hard Lock Dates.

---

## 10. Business Rules

1. Every posted `JournalEntry` must satisfy $\sum \text{baseDebit} = \sum \text{baseCredit}$.
2. Posted ledger entries are immutable; voiding or correcting creates a linked reversing/adjusting entry.
3. Direct manual journals to system control accounts (`A/R`, `A/P`, `Bank`, `Inventory`) are blocked.
4. Transactions dated `<= softLockDate` are blocked for non-admins; `<= hardLockDate` are blocked for all users.
5. `Draft` documents never impact the General Ledger or financial statements.

---

## 11. Permissions & Access Control

- **Organization-Level Roles:** Org Owner, Org Admin, Practice Staff, Billing Admin.
- **Company-Level Roles:** Company Admin (Adviser), Standard Bookkeeper, Accounts Receivable Only, Accounts Payable Only, Read-Only / Reports Only, and **Custom Roles** with granular module/action permissions (`view`, `create`, `edit`, `approve`, `void`, `lock`, `export`).

---

## 12. Reporting Requirements

- **Authoritative Source:** All financial reports derive exclusively from posted `journal_lines` and sub-ledger allocations.
- **Required Statements:** Trial Balance, Profit & Loss, Balance Sheet, Cash Flow Statement, General Ledger Detail, A/R Aging, A/P Aging, Tax Summary, Budget vs. Actual.
- **Capabilities:** Runtime Cash vs. Accrual toggle, comparative periods, Tracking Dimension filtering, CSV/PDF export, scheduled BullMQ email delivery.

---

## 13. Integration Requirements

- **Banking Imports:** Standard CSV, OFX, QIF parsers (MVP); external bank-feed aggregator interface (Open Decision).
- **Storage:** Neon Object Storage via S3-compatible SDK (`@aws-sdk/client-s3` with `forcePathStyle: true`).
- **Webhooks & Public API (P3):** Signed outbound webhooks for invoice/payment events and scoped API keys.

---

## 14. Security Requirements

- Better Auth session security (HTTP-only, Secure, SameSite cookies, optional MFA).
- Mandatory `companyId` + `organizationId` tenant scoping on every query and mutation.
- Private Neon Object Storage buckets with short-lived presigned URLs and server-side RBAC checks.
- Immutable append-only `audit_logs` for all financial, permission, and configuration changes.

---

## 15. Performance Requirements

- Server-side pagination, sorting, and filtering on all operational tables.
- Composite indexes starting with `(company_id, ...)` for all tenant-scoped queries.
- Redis caching for frequently read COA, permissions, and heavy report snapshots.
- Offload PDF generation, CSV/OFX imports, recurring schedules, and depreciation batches to BullMQ workers.

---

## 16. Acceptance Criteria

- **Ledger Integrity:** Automated test suite proves 0 unbalanced journals can be committed, 0 posted journals can be mutated/deleted, and Trial Balance always sums to 0 net difference.
- **Tenant Isolation:** Cross-tenant integration tests prove Company A users cannot read, write, or download files belonging to Company B.
- **Period Locks:** Attempts to post/void into a soft-locked or hard-locked period fail deterministically with HTTP 403/422.

---

## 17. Out-of-Scope Features (Permanent)

- **All AI / ML Features:** No LLMs, AI chatbots, AI categorization, AI OCR, or AI financial forecasting.
- **Client-side floating-point money math.**
- **Hard-deletion of posted financial records or used COA accounts.**

---

## 18. Future Expansion Capabilities

- Multi-company intercompany eliminations and consolidated statements (P3).
- Jurisdiction-specific statutory payroll modules or third-party payroll connectors (P3).
- Public REST/GraphQL API and third-party app marketplace (P3).
