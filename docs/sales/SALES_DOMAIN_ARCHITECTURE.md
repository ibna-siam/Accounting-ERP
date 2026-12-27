# Sales Domain Architecture (Phase 7)

## Overview
The Sales, Invoicing & Accounts Receivable (AR) module is implemented as an isolated domain inside the modular monolith, integrating cleanly with:
- **Phase 4 (Auth, Multi-Tenancy & RBAC):** Company-scoped tenant guards (`requirePermission`) and fine-grained sales permissions.
- **Phase 5 (Accounting Core):** All GL postings and reversals flow exclusively through `AccountingPostingService`.
- **Phase 6 (Unified Contacts):** Customers are referenced via stable `contacts.id` foreign keys and snapshotted onto issued sales documents.

## Core Sub-Domains & Files
- **Schema (`src/lib/db/schema/sales.ts`):** 9 company-scoped tables (`sales_settings`, `sales_tax_rates`, `estimates`, `estimate_lines`, `invoices`, `invoice_lines`, `credit_notes`, `credit_note_lines`, `sales_documents`).
- **Calculations (`src/server/sales/calculations.ts`):** Pure `decimal.js` calculation engine, lifecycle state machines, aging bucket classification, and balanced GL line builders.
- **Services (`src/server/sales/*-service.ts`):** `settings-service.ts`, `estimates-service.ts`, `invoices-service.ts`, `credit-notes-service.ts`, `ar-service.ts`, `pdf-service.ts`.
- **REST APIs (`src/app/api/sales/**`):** 8 Zod-validated, RBAC-enforced route handlers.
- **UI (`src/app/sales/**`):** Estimates, Invoices, Invoice Detail, Credit Notes, and Accounts Receivable pages preserving the approved Phase 2 Soft-Elevated Indigo design system.

## Strict Boundaries
- **Zero AI/LLM Features:** Permanently excluded.
- **No Direct GL Writes:** Never writes directly to `journal_entries` or `journal_lines`.
- **No Phase 8 Payment Allocation:** Invoices cannot be marked `PAID` without actual payment allocations (deferred to Phase 8).
