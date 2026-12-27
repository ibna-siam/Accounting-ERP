# Phase 14: Procurement Architecture

**Project:** Cloud Accounting ERP  
**Module:** Purchase Order Management & Procurement Workflow  
**Status:** Implemented (Local Migration `0009_pale_sersi.sql` Pending Explicit User Approval)

---

## 1. Architectural Principles

1. **Zero Entity Duplication:** Reuses Phase 6 `contacts` (suppliers), Phase 8 `supplier_bills`, Phase 12 `evaluateBudgetControlForLines`, and Phase 13 `inventory_items`, `inventory_warehouses`, and `recordStockReceipt` / `reverseStockMovement`.
2. **No Duplicate Accounting or Stock Ledgers:** Purchase Requisitions, RFQs, Quotations, and Purchase Orders do not create General Ledger entries. Goods Receipts post physical arrivals through the Phase 13 immutable stock ledger (`skipJournalPosting: true`) so they never duplicate Supplier Bill AP/Inventory accounting.
3. **Exact Decimal Precision:** All PO totals, discounts, taxes, shipping, open commitments, and three-way match tolerances use `decimal.js` and PostgreSQL `NUMERIC(19, 4)`.
4. **100% AI-Free:** Zero LLM or AI supplier scoring, recommendations, or automated approvals.
