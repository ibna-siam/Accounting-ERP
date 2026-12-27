# Invoice Document Generation (Phase 7)

## Implementation
- **Library:** `pdf-lib` (pure TypeScript server-side PDF generation; no Chromium/browser runtime required).
- **Service:** `src/server/sales/pdf-service.ts` (`renderInvoicePdfBytes`, `generateAndStoreInvoicePdf`).
- **Metadata Table:** `sales_documents` (stores `organization_id`, `company_id`, `entity_type`, `entity_id`, `bucket_name`, `object_key`, `file_name`, `mime_type`, `size_bytes`).
- **API:** `GET /api/sales/invoices/[id]/pdf` (`invoices.export`).

## Storage & Access Flow
1. Renders an A4 invoice PDF with company name, invoice number, dates, customer snapshot, line items, subtotal, discount, tax, total due, and notes.
2. When Neon Object Storage is configured (`caps.storage === true`), uploads the PDF to the private bucket using `buildTenantObjectKey()` (`org/<orgId>/company/<companyId>/invoice_pdf/<invoiceId>/<fileName>`), records metadata in `sales_documents`, and returns a short-lived presigned download URL (or streams raw PDF bytes when `?download=1`).
3. When storage credentials are absent, streams raw `application/pdf` bytes directly without failing.
