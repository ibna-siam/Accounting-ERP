# Receipt & Supporting Document Management

## 1. Storage Architecture

Reuses private **Neon Object Storage** buckets (`src/lib/storage/*`) with tenant-scoped object keys:
`orgs/{organizationId}/companies/{companyId}/expense_receipts/{yyyy}/{mm}/{docId}-{fileName}`

## 2. Security & Controls

- File type (`ALLOWED_MIME_TYPES`) and size (`MAX_UPLOAD_SIZE_BYTES`) validation.
- Short-lived presigned upload (`PUT`) and download (`GET`) URLs — never permanent public URLs or storage credentials.
- Company and employee ownership checks on both registration and download URL issuance.
- Deterministic `content_fingerprint` duplicate detection (`is_duplicate_fingerprint`).
- Retention end date calculated from `expense_settings.receipt_retention_years` (default `7` years).
- **No OCR / AI extraction:** All line amounts and merchants are entered manually.
