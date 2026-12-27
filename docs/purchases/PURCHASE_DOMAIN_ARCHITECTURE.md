# Purchase Domain Architecture (Phase 8)

## Overview
Phase 8 implements the Purchases, Supplier Bills, Supplier Credit Notes, Accounts Payable (AP), and Shared Payment/Allocation Foundation inside the modular monolith, integrating cleanly with:
- **Phase 4 (Auth, Multi-Tenancy & RBAC):** Company-scoped guards (`requirePermission`) and granular `purchases.*`, `supplier_credit_notes.*`, `accounts_payable.*`, and `payments.*` permissions.
- **Phase 5 (Accounting Core):** Every GL posting and reversal flows exclusively through `AccountingPostingService`.
- **Phase 6 (Unified Contacts):** Suppliers use existing `contacts` records with `SUPPLIER` roles—no duplicate supplier identity tables.
- **Phase 7 (Sales & AR):** Reuses the single `decimal.js` calculation engine (`src/server/sales/calculations.ts`) and activates AR payment allocation (`paymentAllocationEnabled: true`).

## Schema & Services
- **Purchases Schema (`src/lib/db/schema/purchases.ts`):** 7 tables (`purchase_settings`, `purchase_tax_rates`, `supplier_bills`, `supplier_bill_lines`, `supplier_credit_notes`, `supplier_credit_note_lines`, `purchase_documents`).
- **Shared Payments Schema (`src/lib/db/schema/payments.ts`):** 2 tables (`payments`, `payment_allocations`) serving both Customer Receipts (AR) and Supplier Payments (AP).
- **Services:** `src/server/purchases/*-service.ts` and `src/server/payments/service.ts`.
- **AI Exclusion:** Permanently zero AI/LLM functionality.
