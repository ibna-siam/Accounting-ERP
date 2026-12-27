import "server-only";
import { Redis } from "@upstash/redis";
import { requireUpstashRedisEnv } from "@/lib/env/server";

const globalForUpstash = globalThis as unknown as {
  upstashRedis?: Redis;
};

export function getUpstashRedis(): Redis {
  if (globalForUpstash.upstashRedis) return globalForUpstash.upstashRedis;
  const { url, token } = requireUpstashRedisEnv();
  const client = new Redis({ url, token });
  if (process.env.NODE_ENV !== "production") {
    globalForUpstash.upstashRedis = client;
  }
  return client;
}

export async function checkUpstashRedisHealth(): Promise<{
  status: "connected" | "unconfigured" | "error";
  latencyMs?: number;
  error?: string;
}> {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return { status: "unconfigured" };
  }
  const start = Date.now();
  try {
    const client = getUpstashRedis();
    await client.ping();
    return { status: "connected", latencyMs: Date.now() - start };
  } catch (err) {
    return {
      status: "error",
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Upstash Redis health check failed",
    };
  }
}
