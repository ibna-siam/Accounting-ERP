# Phase 16: Customer Returns, Sales Returns & Refund Architecture

**Project:** Cloud Accounting ERP  
**Module:** Customer Returns, Sales Returns & Refund Management  
**Status:** Implemented (Local Migration `0011_furry_the_leader.sql` Pending Explicit User Approval)

---

## 1. End-to-End Controlled Return Flow

`Customer → Original Sales Order / Invoice / Shipment → RMA Request → Return Eligibility Validation → Approval (Separation of Duties) → Return Goods Receipt (Non-Saleable Staging) → Structured Inspection & Mixed Disposition (RESTOCK / QUARANTINE / DAMAGED / WRITE_OFF) → Inventory Restock & COGS Reversal (Phase 13) → Phase 7 Credit Note Issuance → Refund Request / Approval / GL Disbursement (AccountingPostingService) or Account Credit`

## 2. Core Boundaries

- **Zero Competing Engines:** Extends Phase 7 `credit-notes-service.ts`, Phase 13 `recordStockReceipt()`, Phase 15 `sales_orders` / `shipments`, and Phase 5 `AccountingPostingService`.
- **Receipt != Saleable Stock:** Physically receiving returned goods records `return_receipts` without increasing saleable `inventory_stock_balances`. Only inspected items approved with `RESTOCK` disposition enter saleable inventory.
- **Request != Credit Note:** An RMA request alone never creates a credit note; credit notes require received/inspected goods and explicit `generateCreditNoteForReturn()`.
- **100% AI-Free:** Deterministic `decimal.js` eligibility, fee, and refund validation.
