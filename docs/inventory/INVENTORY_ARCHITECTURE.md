# Phase 13: Inventory Architecture

**Project:** Cloud Accounting ERP  
**Module:** Inventory Management & Inventory Cost Accounting  
**Status:** Implemented (Local Migration `0008_wise_flatman.sql` Pending Explicit User Approval)

---

## 1. Core Architectural Principles

1. **Company-Scoped Multi-Tenancy:** Every warehouse, unit, category, item, stock balance, movement, cost layer, transfer, and stock count is isolated by `company_id`.
2. **Separation of Subledger and General Ledger:** `inventory_movements` is the immutable operational stock movement ledger; `journal_entries` / `journal_lines` remain the single authoritative General Ledger. All financial postings flow exclusively through `AccountingPostingService`.
3. **Zero Floating-Point Arithmetic:** Quantities (`NUMERIC(19, 4)`), monetary values (`NUMERIC(19, 4)`), and unit costs (`NUMERIC(20, 8)`) are computed strictly with `decimal.js`.
4. **Item Classification Integrity:** Only `INVENTORY` items create stock movements and valuation layers; `NON_INVENTORY` and `SERVICE` items are catalog-only and never touch stock quantities or COGS.
5. **100% AI-Free:** All costing, valuation, aging, reorder alerts, and GL reconciliation are deterministic and rule-based.

---

## 2. Module Map

| Layer | Files | Responsibility |
| --- | --- | --- |
| **Schema & Relations** | `src/lib/db/schema/inventory.ts`, `src/lib/db/relations.ts` | 11 normalized tables + relational definitions |
| **Pure Costing Engine** | `src/server/inventory/costing-engine.ts` | Unit conversion, FIFO layer consumption, Perpetual WAC receipt/issue, FIFO aging buckets, transfer/count state machines |
| **Master Data Service** | `src/server/inventory/master-service.ts` | Settings, Units, Categories, Warehouses, Items, COA validation, valuation method lock |
| **Immutable Stock Ledger** | `src/server/inventory/ledger-service.ts` | `FOR UPDATE` row-locked receipts, issues, returns, write-offs, reversals, GL & Budget Control integration |
| **Operations Service** | `src/server/inventory/operations-service.ts` | 2-step Warehouse Transfers (`IN_TRANSIT` → `COMPLETED`) and approval-controlled Stock Counts |
| **Reporting & GL Recon** | `src/server/inventory/reporting-service.ts` | Summary, Stock on Hand, Valuation, Movements, FIFO Aging, Reorder, COGS, Inventory-to-GL Reconciliation |
| **REST APIs** | `src/app/api/inventory/**` | 8 RBAC-enforced endpoints + formula-safe CSV export |
| **UI Workspaces** | `src/app/inventory/**` | 5 App Router pages preserving the approved Phase 2 design |
