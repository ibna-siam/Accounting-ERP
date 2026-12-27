import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://127.0.0.1:3000"),

  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_URL_UNPOOLED: z.string().min(1).optional(),

  NEON_STORAGE_ENDPOINT: z.string().url().optional(),
  NEON_STORAGE_REGION: z.string().min(1).optional(),
  NEON_STORAGE_BUCKET: z.string().min(1).optional(),
  NEON_STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
  NEON_STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),

  REDIS_URL: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),

  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  EMAIL_FROM: z.string().email().optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${formatted}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetServerEnvCache(): void {
  cachedEnv = null;
}

export function requireDatabaseEnv(): { pooledUrl: string; unpooledUrl?: string } {
  const env = getServerEnv();
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for PostgreSQL operations.");
  }
  return { pooledUrl: env.DATABASE_URL, unpooledUrl: env.DATABASE_URL_UNPOOLED };
}

export function requireStorageEnv() {
  const env = getServerEnv();
  if (
    !env.NEON_STORAGE_ENDPOINT ||
    !env.NEON_STORAGE_REGION ||
    !env.NEON_STORAGE_BUCKET ||
    !env.NEON_STORAGE_ACCESS_KEY_ID ||
    !env.NEON_STORAGE_SECRET_ACCESS_KEY
  ) {
    throw new Error(
      "Missing Neon Object Storage configuration (NEON_STORAGE_ENDPOINT, NEON_STORAGE_REGION, NEON_STORAGE_BUCKET, NEON_STORAGE_ACCESS_KEY_ID, NEON_STORAGE_SECRET_ACCESS_KEY)."
    );
  }
  return {
    endpoint: env.NEON_STORAGE_ENDPOINT,
    region: env.NEON_STORAGE_REGION,
    bucket: env.NEON_STORAGE_BUCKET,
    accessKeyId: env.NEON_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: env.NEON_STORAGE_SECRET_ACCESS_KEY,
  };
}

export function requireRedisEnv(): string {
  const env = getServerEnv();
  if (!env.REDIS_URL) {
    throw new Error("REDIS_URL is required for Redis and BullMQ operations.");
  }
  return env.REDIS_URL;
}

export function requireUpstashRedisEnv(): { url: string; token: string } {
  const env = getServerEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required for Upstash Redis.");
  }
  return { url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN };
}

export function getConfiguredCapabilities() {
  const env = getServerEnv();
  return {
    database: Boolean(env.DATABASE_URL),
    databaseUnpooled: Boolean(env.DATABASE_URL_UNPOOLED),
    storage: Boolean(
      env.NEON_STORAGE_ENDPOINT &&
        env.NEON_STORAGE_REGION &&
        env.NEON_STORAGE_BUCKET &&
        env.NEON_STORAGE_ACCESS_KEY_ID &&
        env.NEON_STORAGE_SECRET_ACCESS_KEY
    ),
    redis: Boolean(env.REDIS_URL),
    upstashRedis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
  };
}
