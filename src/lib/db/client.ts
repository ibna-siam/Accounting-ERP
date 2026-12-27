import "server-only";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { requireDatabaseEnv } from "@/lib/env/server";
import * as schema from "./schema";

neonConfig.webSocketConstructor = ws;

type AppDatabase = NeonDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  neonPool?: Pool;
  drizzleDb?: AppDatabase;
};

export function getPool(): Pool {
  if (globalForDb.neonPool) return globalForDb.neonPool;
  const { pooledUrl } = requireDatabaseEnv();
  const pool = new Pool({ connectionString: pooledUrl });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.neonPool = pool;
  }
  return pool;
}

export function getDb(): AppDatabase {
  if (globalForDb.drizzleDb) return globalForDb.drizzleDb;
  const db = drizzle(getPool(), { schema });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.drizzleDb = db;
  }
  return db;
}

export async function checkDatabaseHealth(): Promise<{
  status: "connected" | "unconfigured" | "error";
  latencyMs?: number;
  error?: string;
}> {
  if (!process.env.DATABASE_URL) {
    return { status: "unconfigured" };
  }
  const start = Date.now();
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return { status: "connected", latencyMs: Date.now() - start };
  } catch (err) {
    return {
      status: "error",
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Database health check failed",
    };
  }
}
