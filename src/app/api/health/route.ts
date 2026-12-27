import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { getConfiguredCapabilities } from "@/lib/env/server";
import { logger } from "@/lib/logger";
import { checkRedisHealth } from "@/lib/queue/connection";
import { checkUpstashRedisHealth } from "@/lib/redis";
import { checkStorageHealth } from "@/lib/storage";
import { resolveCorrelationId } from "@/lib/utils/correlation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  const configured = getConfiguredCapabilities();

  const [database, storage, redis, upstashRedis] = await Promise.all([
    checkDatabaseHealth(),
    checkStorageHealth(),
    checkRedisHealth(),
    checkUpstashRedisHealth(),
  ]);

  const hasFailure =
    database.status === "error" ||
    storage.status === "error" ||
    redis.status === "error" ||
    upstashRedis.status === "error";

  const status = hasFailure ? "degraded" : "ok";

  logger.info("Health check executed", {
    module: "health",
    correlationId,
    status,
    dbStatus: database.status,
    storageStatus: storage.status,
    redisStatus: redis.status,
    upstashRedisStatus: upstashRedis.status,
  });

  return NextResponse.json(
    {
      status,
      timestamp: new Date().toISOString(),
      correlationId,
      configured,
      services: {
        database,
        storage,
        redis,
        upstashRedis,
      },
    },
    { status: hasFailure ? 503 : 200 }
  );
}
