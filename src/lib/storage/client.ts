import "server-only";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { requireStorageEnv } from "@/lib/env/server";

const globalForStorage = globalThis as unknown as {
  neonS3Client?: S3Client;
};

export function getStorageClient(): S3Client {
  if (globalForStorage.neonS3Client) return globalForStorage.neonS3Client;
  const cfg = requireStorageEnv();
  const client = new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  if (process.env.NODE_ENV !== "production") {
    globalForStorage.neonS3Client = client;
  }
  return client;
}

export async function checkStorageHealth(): Promise<{
  status: "connected" | "unconfigured" | "error";
  latencyMs?: number;
  error?: string;
}> {
  if (
    !process.env.NEON_STORAGE_ENDPOINT ||
    !process.env.NEON_STORAGE_REGION ||
    !process.env.NEON_STORAGE_BUCKET ||
    !process.env.NEON_STORAGE_ACCESS_KEY_ID ||
    !process.env.NEON_STORAGE_SECRET_ACCESS_KEY
  ) {
    return { status: "unconfigured" };
  }
  const start = Date.now();
  try {
    const client = getStorageClient();
    await client.send(new HeadBucketCommand({ Bucket: process.env.NEON_STORAGE_BUCKET }));
    return { status: "connected", latencyMs: Date.now() - start };
  } catch (err) {
    return {
      status: "error",
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Storage health check failed",
    };
  }
}
