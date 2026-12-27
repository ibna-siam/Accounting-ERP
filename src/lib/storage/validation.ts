import { ValidationError } from "@/lib/errors";

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/csv",
  "application/x-ofx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB

const SAFE_SEGMENT = /^[a-zA-Z0-9_-]{1,64}$/;

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new ValidationError("Invalid file name.");
  }
  return cleaned;
}

export function validateUploadMetadata(input: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}) {
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new ValidationError(`Unsupported file type: ${input.mimeType}`);
  }
  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_SIZE_BYTES) {
    throw new ValidationError(`File size must be between 1 byte and ${MAX_UPLOAD_SIZE_BYTES} bytes.`);
  }
  return {
    sanitizedName: sanitizeFileName(input.fileName),
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
  };
}

export function buildTenantObjectKey(params: {
  organizationId: string;
  companyId: string;
  entityType: string;
  documentId: string;
  fileName: string;
  date?: Date;
}): string {
  if (!SAFE_SEGMENT.test(params.organizationId) || !SAFE_SEGMENT.test(params.companyId)) {
    throw new ValidationError("Invalid tenant identifier for storage key.");
  }
  if (!SAFE_SEGMENT.test(params.entityType) || !SAFE_SEGMENT.test(params.documentId)) {
    throw new ValidationError("Invalid entity or document identifier for storage key.");
  }
  const now = params.date ?? new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const safeName = sanitizeFileName(params.fileName);

  return `orgs/${params.organizationId}/companies/${params.companyId}/${params.entityType}/${year}/${month}/${params.documentId}-${safeName}`;
}

export function assertObjectKeyBelongsToTenant(
  objectKey: string,
  organizationId: string,
  companyId: string
): void {
  if (objectKey.includes("..") || objectKey.startsWith("/")) {
    throw new ValidationError("Invalid object key.");
  }
  const expectedPrefix = `orgs/${organizationId}/companies/${companyId}/`;
  if (!objectKey.startsWith(expectedPrefix)) {
    throw new ValidationError("Object key does not belong to the active organization and company.");
  }
}
