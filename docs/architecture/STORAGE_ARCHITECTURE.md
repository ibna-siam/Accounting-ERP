# File Storage Architecture (Neon Object Storage)

**Phase:** Phase 1  
**Date:** 2026-12-06  

---

## 1. Neon Storage Capability Verification

During Phase 1, we inspected Neon's official documentation (`docs/storage/overview`, `docs/storage/buckets`, `docs/storage/authentication`) and verified live availability via Neon MCP `get_storage` on an existing project branch in `aws-ap-southeast-1`:
- **Status:** **Native Neon Object Storage is available and enabled** (`enabled: true`, `s3_endpoint: https://<branch-id>.storage.c-<N>.<region>.aws.neon.tech`, `force_path_style: true`).
- **Architecture:** Neon Object Storage is an S3-compatible object storage service built into Neon projects that **branches copy-on-write with the PostgreSQL database**.
- **Separation of Concerns:** Binary files (receipts, vendor bill PDFs, generated invoice PDFs, bank statement CSV/OFX files, report exports) are **never** stored as `BYTEA` blobs in PostgreSQL. Binary objects reside in **Neon Object Storage**, while relational metadata, ownership, and entity links reside in the Neon PostgreSQL `documents` table.

---

## 2. Bucket & Credential Design

- **Bucket Access Level:** **`private`** (default; set at bucket creation via Neon Console/API/CLI). All reads and writes require valid Neon storage credentials or server-generated short-lived presigned URLs.
- **Credential Scopes:**
  - Server/Worker upload & delete service: `storage:write` (includes read) mapped to `@aws-sdk/client-s3` (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `forcePathStyle: true`).
  - Read-only / presigned GET service: `storage:read` where least privilege is desired.
- **Key Naming Convention (Tenant-Isolated):**
  ```text
  orgs/{organizationId}/companies/{companyId}/{entityType}/{year}/{month}/{documentId}-{sanitizedFileName}
  ```

---

## 3. Upload, Validation & Secure Access Flow

1. **Upload Request:** Client requests an upload slot via Server Action/API (`fileName`, `mimeType`, `sizeBytes`, `entityType`, `entityId`).
2. **Server Validation:**
   - Verify RBAC (`document:upload`) and `companyId` ownership of `entityId`.
   - Enforce allowlisted MIME types (`application/pdf`, `image/png`, `image/jpeg`, `text/csv`, `application/x-ofx`) and max file size (e.g., **25 MB** per accounting attachment; Neon supports up to 5 GiB single-PUT / 10 GiB multipart).
3. **Presigned PUT:** Server inserts a `PENDING` row in `documents` and generates a short-lived presigned PUT URL (e.g., 5 minutes) bound to exact `Content-Type` and `object_key`.
4. **Direct Upload & Confirmation:** Client uploads directly to Neon Object Storage, then calls `confirmUpload(documentId)` which verifies object existence (`HeadObject`) and marks `documents.status = 'ACTIVE'`.
5. **Secure Download:** Client requests download → server verifies `companyId` + `document:view` permission → issues short-lived presigned GET URL (e.g., 60 seconds).

---

## 4. PDF Generation, Limits, Backup & Retention

- **Generated PDFs (Invoices, Quotes, Financial Reports):** Generated asynchronously by BullMQ workers (or on-demand for single invoices), uploaded to Neon Object Storage under `generated-pdfs/`, and linked in `documents`.
- **Known Neon Object Storage Constraints (Documented):**
  - **Single Region, No Built-in CDN:** Objects are served from the project's Neon region (`aws-ap-southeast-1`, `aws-us-east-1`, `aws-us-east-2`, or `aws-eu-central-1`).
  - **No S3 ACL/Policy Writes:** `PutBucketAcl`, `PutBucketPolicy`, `PutObjectAcl` return `501 Not Implemented`; access is governed strictly by bucket creation level (`private`) and Neon credentials.
  - **Network Controls:** Neon IP Allow and Private Networking do not restrict Object Storage endpoints; security relies on credential secrecy and short-lived presigned URLs.
  - **Branch Restore Behavior:** Neon `reset-from-parent` resets both Postgres and Storage, whereas a point-in-time Postgres `restore` rolls back Postgres **only** and leaves Object Storage objects untouched. Therefore, `documents` soft-deletes (`status = 'ARCHIVED'`) rather than immediately deleting objects, with a scheduled BullMQ retention/cleanup policy for expired `PENDING` or archived objects.
- **Quota & Cost:** Free plan includes 5 GB; paid plans are metered per GB with no hard object cap.
