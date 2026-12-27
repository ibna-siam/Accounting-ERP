import IORedis from "ioredis";

export function getRedisUrl(): string {
  const url = process.env.REDIS_URL;
  if (!url) {
    throw new Error("REDIS_URL is required for Redis and BullMQ operations.");
  }
  return url;
}

export function createRedisConnection(): IORedis {
  return new IORedis(getRedisUrl(), {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });
}

export async function checkRedisHealth(): Promise<{
  status: "connected" | "unconfigured" | "error";
  latencyMs?: number;
  error?: string;
}> {
  if (!process.env.REDIS_URL) {
    return { status: "unconfigured" };
  }
  const start = Date.now();
  const client = createRedisConnection();
  try {
    await client.connect();
    await client.ping();
    return { status: "connected", latencyMs: Date.now() - start };
  } catch (err) {
    return {
      status: "error",
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Redis health check failed",
    };
  } finally {
    client.disconnect();
  }
}
