# Infrastructure Testing

**Runner:** Vitest (`npm.cmd test`) configured via [vitest.config.ts](file:///d:/Project/Accounting%20ERP/vitest.config.ts).  
**Suite:** [infrastructure.test.ts](file:///d:/Project/Accounting%20ERP/src/__tests__/infrastructure.test.ts).

## Coverage
- **Environment Validation:** Unconfigured capability detection and explicit missing-variable error throws.
- **Error Serialization:** `AppError` / `ValidationError` HTTP status and `correlationId` formatting.
- **Neon Object Storage:** Tenant object key builder, path-traversal and cross-tenant rejection, MIME/size validation, and S3-compatible presigned `PUT`/`GET` URL generation.
- **BullMQ Contract:** Zod schema validation for `diagnosticsJobSchema`.
- **Health Endpoint:** Direct invocation of `GET /api/health` verifying HTTP 200 and zero secret leakage.
