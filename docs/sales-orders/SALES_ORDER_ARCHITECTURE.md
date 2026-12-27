# Phase 15: Sales Order & Order Fulfillment Architecture

**Project:** Cloud Accounting ERP  
**Module:** Sales Order Management & Order Fulfillment  
**Status:** Implemented (Local Migration `0010_illegal_leech.sql` Pending Explicit User Approval)

---

## 1. End-to-End Flow

`Customer → Estimate (Optional) → Sales Order → Stock Reservation → Picking → Packing → Shipment / Dispatch (COGS via Inventory Ledger) → Draft Sales Invoice (Phase 7) → Invoice Issue (Revenue & AR via AccountingPostingService) → Payment Allocation (Phase 8)`

## 2. Core Boundaries

- **Zero Duplicate Engines:** Reuses Phase 6 `contacts`, Phase 7 `estimates` & `createInvoiceDraft()`, Phase 13 `inventory_stock_balances` & `recordStockIssue()`, and Phase 5 `AccountingPostingService`.
- **No Premature Revenue:** Creating, approving, confirming, or fulfilling a Sales Order never posts revenue or AR journal entries; revenue is recognized strictly when a generated invoice is issued via Phase 7.
- **No Artificial Stock Movements for Reservations:** Reservations atomically lock `inventory_stock_balances` (`FOR UPDATE`) and increment `quantity_reserved`; physical stock reduction only occurs on shipment dispatch via `recordStockIssue()`.
- **100% AI-Free:** Zero LLM or AI logic anywhere.
