# Neon Object Storage Setup

**Phase:** Phase 3  
**Date:** 2026-12-21  

---

## 1. S3-Compatible Client & Presigned URLs
- **Client:** `@aws-sdk/client-s3` configured with `forcePathStyle: true` in [client.ts](file:///d:/Project/Accounting%20ERP/src/lib/storage/client.ts).
- **Presigned URLs:** `@aws-sdk/s3-request-presigner` in [presign.ts](file:///d:/Project/Accounting%20ERP/src/lib/storage/presign.ts) generates:
  - **Upload (`PutObjectCommand`):** 5-minute TTL (`300s`), bound to exact `objectKey`, `ContentType`, and `ContentLength`.
  - **Download (`GetObjectCommand`):** 1-minute TTL (`60s`).
- **Tenant & File Validation ([validation.ts](file:///d:/Project/Accounting%20ERP/src/lib/storage/validation.ts)):**
  - Allowlisted MIME types: `application/pdf`, `image/png`, `image/jpeg`, `text/csv`, `application/x-ofx`, `.xlsx`.
  - Maximum upload size: `25 MiB` (`26,214,400` bytes).
  - Enforced key structure: `orgs/{organizationId}/companies/{companyId}/{entityType}/{year}/{month}/{documentId}-{sanitizedFileName}` with traversal (`..`) and cross-tenant prefix checks.

## 2. Neon MCP Verification & Manual Approval Gate
- Inspected existing Neon project `divine-cell-31929970` (`br-cool-boat-b34vcu5f`) via read-only `list_storage_buckets` → `[]` (no buckets exist).
- Per Phase 3 rules, **no buckets were created**. Before Phase 4, the user must approve creating a `private` Neon Object Storage bucket (e.g., `accounting-erp-documents-dev` and `accounting-erp-documents-prod`) and minting `storage:read` / `storage:write` credentials.
