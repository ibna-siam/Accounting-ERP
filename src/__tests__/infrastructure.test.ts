import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as healthGet } from "@/app/api/health/route";
import { resetServerEnvCache, getConfiguredCapabilities, requireDatabaseEnv, requireStorageEnv } from "@/lib/env/server";
import { ValidationError, toErrorPayload } from "@/lib/errors";
import { diagnosticsJobSchema } from "@/lib/queue/queues";
import {
  assertObjectKeyBelongsToTenant,
  buildTenantObjectKey,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  MAX_UPLOAD_SIZE_BYTES,
  validateUploadMetadata,
} from "@/lib/storage";

describe("Phase 3 Infrastructure Foundation", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetServerEnvCache();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetServerEnvCache();
  });

  describe("Environment Validation", () => {
    it("reports unconfigured capabilities when optional infra env vars are absent", () => {
      delete process.env.DATABASE_URL;
      delete process.env.NEON_STORAGE_ENDPOINT;
      delete process.env.REDIS_URL;
      const caps = getConfiguredCapabilities();
      expect(caps.database).toBe(false);
      expect(caps.storage).toBe(false);
      expect(caps.redis).toBe(false);
    });

    it("throws clear errors when required DB or storage env vars are missing", () => {
      delete process.env.DATABASE_URL;
      delete process.env.NEON_STORAGE_ENDPOINT;
      expect(() => requireDatabaseEnv()).toThrow(/DATABASE_URL/);
      expect(() => requireStorageEnv()).toThrow(/NEON_STORAGE_ENDPOINT/);
    });
  });

  describe("Error Serialization", () => {
    it("serializes AppError with correlationId and status", () => {
      const err = new ValidationError("Invalid payload", { amount: ["Must be positive"] });
      const res = toErrorPayload(err, "corr-123");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.correlationId).toBe("corr-123");
    });
  });

  describe("Neon Object Storage Validation & Presigned URLs", () => {
    it("builds tenant-scoped object keys and blocks cross-tenant or traversal keys", () => {
      const key = buildTenantObjectKey({
        organizationId: "org_1",
        companyId: "comp_1",
        entityType: "bill",
        documentId: "doc_1",
        fileName: "invoice (2026).pdf",
        date: new Date("2026-12-06T00:00:00Z"),
      });
      expect(key).toBe("orgs/org_1/companies/comp_1/bill/2026/12/doc_1-invoice__2026_.pdf");
      expect(() => assertObjectKeyBelongsToTenant(key, "org_1", "comp_1")).not.toThrow();
      expect(() => assertObjectKeyBelongsToTenant(key, "org_1", "comp_2")).toThrow();
      expect(() => assertObjectKeyBelongsToTenant("orgs/org_1/companies/comp_1/../secret", "org_1", "comp_1")).toThrow();
    });

    it("enforces MIME allowlist and max upload size", () => {
      expect(() =>
        validateUploadMetadata({ fileName: "script.exe", mimeType: "application/x-msdownload", sizeBytes: 100 })
      ).toThrow(/Unsupported file type/);
      expect(() =>
        validateUploadMetadata({
          fileName: "huge.pdf",
          mimeType: "application/pdf",
          sizeBytes: MAX_UPLOAD_SIZE_BYTES + 1,
        })
      ).toThrow(/File size/);
    });

    it("generates short-lived S3-compatible presigned PUT and GET URLs", async () => {
      process.env.NEON_STORAGE_ENDPOINT = "https://br-example.storage.c-4.ap-southeast-1.aws.neon.tech";
      process.env.NEON_STORAGE_REGION = "ap-southeast-1";
      process.env.NEON_STORAGE_BUCKET = "erp-docs-dev";
      process.env.NEON_STORAGE_ACCESS_KEY_ID = "nak_test_123";
      process.env.NEON_STORAGE_SECRET_ACCESS_KEY = "nsk_test_secret_456";

      const key = "orgs/org_1/companies/comp_1/bill/2026/12/doc_1-receipt.pdf";
      const putRes = await createPresignedUploadUrl({
        organizationId: "org_1",
        companyId: "comp_1",
        objectKey: key,
        fileName: "receipt.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1024,
      });
      expect(putRes.url).toContain("br-example.storage.c-4.ap-southeast-1.aws.neon.tech/erp-docs-dev/");
      expect(putRes.url).toContain("X-Amz-Signature=");
      expect(putRes.expiresInSeconds).toBe(300);

      const getRes = await createPresignedDownloadUrl({
        organizationId: "org_1",
        companyId: "comp_1",
        objectKey: key,
      });
      expect(getRes.url).toContain("X-Amz-Signature=");
      expect(getRes.expiresInSeconds).toBe(60);
    });
  });

  describe("BullMQ Job Contract", () => {
    it("validates diagnostics job payloads with Zod", () => {
      const valid = diagnosticsJobSchema.safeParse({
        correlationId: "req-1",
        requestedAt: new Date().toISOString(),
        source: "health-check",
      });
      expect(valid.success).toBe(true);

      const invalid = diagnosticsJobSchema.safeParse({ correlationId: "" });
      expect(invalid.success).toBe(false);
    });
  });

  describe("Health Endpoint", () => {
    it("returns 200 with unconfigured service statuses and no secrets when env is empty", async () => {
      delete process.env.DATABASE_URL;
      delete process.env.NEON_STORAGE_ENDPOINT;
      delete process.env.REDIS_URL;

      const response = await healthGet(new Request("http://127.0.0.1:3000/api/health"));
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.status).toBe("ok");
      expect(json.services.database.status).toBe("unconfigured");
      expect(json.services.storage.status).toBe("unconfigured");
      expect(json.services.redis.status).toBe("unconfigured");
    });
  });
});
