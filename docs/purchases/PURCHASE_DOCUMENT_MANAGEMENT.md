# Purchase Document Management (Phase 8)

## Implementation
- **Library:** Reuses `pdf-lib` (`src/server/purchases/pdf-service.ts`).
- **Storage:** Private Neon Object Storage bucket (`accounting-erp-documents`) via `buildTenantObjectKey()` (`org/<orgId>/company/<companyId>/supplier_bill_pdf/<billId>/<fileName>`).
- **Metadata Table:** `purchase_documents` (`organization_id`, `company_id`, `entity_type`, `entity_id`, `bucket_name`, `object_key`, `file_name`, `mime_type`, `size_bytes`).
- **API:** `GET /api/purchases/bills/[id]/pdf` (`purchases.export`) returning either a short-lived presigned URL or streamed `application/pdf` bytes (`?download=1`).
