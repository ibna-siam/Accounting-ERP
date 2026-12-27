import "server-only";
import { getDb } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import type { DbTransaction } from "@/server/transactions/with-transaction";

const BLOCKED_METADATA_KEYS = new Set([
  "password",
  "passwordHash",
  "token",
  "tokenHash",
  "secret",
  "accessToken",
  "refreshToken",
]);

export function sanitizeAuditMetadata(input: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (BLOCKED_METADATA_KEYS.has(k)) continue;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = sanitizeAuditMetadata(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export interface AuditEventInput {
  organizationId?: string | null;
  companyId?: string | null;
  actorUserId?: string | null;
  eventType: string;
  targetType: string;
  targetId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAuditEvent(input: AuditEventInput, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [inserted] = await executor
    .insert(auditLogs)
    .values({
      organizationId: input.organizationId ?? null,
      companyId: input.companyId ?? null,
      actorUserId: input.actorUserId ?? null,
      eventType: input.eventType,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      metadata: sanitizeAuditMetadata(input.metadata),
    })
    .returning();

  return inserted;
}
