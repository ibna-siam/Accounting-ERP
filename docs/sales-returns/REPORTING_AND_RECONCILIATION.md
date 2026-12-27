# Phase 16: Reporting & Reconciliation

**Source File:** `src/server/sales-returns/reporting-pdf-service.ts`

- **Return Summary & Lifecycle Counts:** Total RMAs, pending approvals, awaiting receipt, received pending inspection, processed returns, return receipts, inspections, and pending refunds.
- **Return-to-Credit-Note & Refund Reconciliation:** Authorized RMA net credit vs actual issued Phase 7 Credit Notes and processed Cash/Bank Refunds.
- **Return-to-Inventory Disposition Summary:** Traceable quantities across `Restocked` (saleable stock), `Quarantined / Repair`, and `Damaged / Written Off`.
- **Return Reasons Breakdown:** Company-scoped frequency by return reason.
- **PDF Document Suite (`pdf-lib`):** `RMA_AUTHORIZATION`, `RETURN_RECEIPT`, `INSPECTION_REPORT`, and `REFUND_CONFIRMATION`.
