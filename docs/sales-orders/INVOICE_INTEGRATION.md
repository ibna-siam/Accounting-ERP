# Phase 15: Sales Invoice Integration

**Source File:** `src/server/sales-orders/fulfillment-service.ts` (`generateInvoiceFromSalesOrder`)

- Delegates directly to Phase 7 `createInvoiceDraft()` — generating a `DRAFT` invoice with preserved customer, line description, unit price, tax rate, and income account snapshots.
- Revenue and Accounts Receivable are **only** recognized when an authorized user subsequently issues the invoice through Phase 7 `issueInvoice()` → `AccountingPostingService`.
- Prevents duplicate invoicing via `sales_order_invoices` unique `(company_id, order_id, invoice_id)` and line-level `quantity_invoiced` tracking.
