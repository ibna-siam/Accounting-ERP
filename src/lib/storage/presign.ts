import "server-only";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireStorageEnv } from "@/lib/env/server";
import { getStorageClient } from "./client";
import { assertObjectKeyBelongsToTenant, validateUploadMetadata } from "./validation";

export const DEFAULT_UPLOAD_TTL_SECONDS = 300; // 5 minutes
export const DEFAULT_DOWNLOAD_TTL_SECONDS = 60; // 1 minute

export async function createPresignedUploadUrl(params: {
  organizationId: string;
  companyId: string;
  objectKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  expiresInSeconds?: number;
}) {
  assertObjectKeyBelongsToTenant(params.objectKey, params.organizationId, params.companyId);
  const validated = validateUploadMetadata({
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
  });

  const { bucket } = requireStorageEnv();
  const client = getStorageClient();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: params.objectKey,
    ContentType: validated.mimeType,
    ContentLength: validated.sizeBytes,
  });

  const url = await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS,
  });

  return {
    url,
    bucket,
    objectKey: params.objectKey,
    expiresInSeconds: params.expiresInSeconds ?? DEFAULT_UPLOAD_TTL_SECONDS,
  };
}

export async function createPresignedDownloadUrl(params: {
  organizationId: string;
  companyId: string;
  objectKey: string;
  expiresInSeconds?: number;
}) {
  assertObjectKeyBelongsToTenant(params.objectKey, params.organizationId, params.companyId);
  const { bucket } = requireStorageEnv();
  const client = getStorageClient();

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: params.objectKey,
  });

  const url = await getSignedUrl(client, command, {
    expiresIn: params.expiresInSeconds ?? DEFAULT_DOWNLOAD_TTL_SECONDS,
  });

  return {
    url,
    bucket,
    objectKey: params.objectKey,
    expiresInSeconds: params.expiresInSeconds ?? DEFAULT_DOWNLOAD_TTL_SECONDS,
  };
}

export async function headTenantObject(params: {
  organizationId: string;
  companyId: string;
  objectKey: string;
}) {
  assertObjectKeyBelongsToTenant(params.objectKey, params.organizationId, params.companyId);
  const { bucket } = requireStorageEnv();
  const client = getStorageClient();
  const res = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: params.objectKey }));
  return {
    contentLength: res.ContentLength ?? 0,
    contentType: res.ContentType ?? "application/octet-stream",
    etag: res.ETag,
  };
}
