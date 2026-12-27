import crypto from "node:crypto";

export function resolveCorrelationId(headers?: Headers): string {
  const incoming = headers?.get("x-request-id")?.trim();
  if (incoming && incoming.length <= 128) return incoming;
  return crypto.randomUUID();
}
