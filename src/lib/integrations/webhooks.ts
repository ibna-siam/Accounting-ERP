import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export const SUPPORTED_WEBHOOK_EVENTS = [
  "invoice.issued",
  "invoice.paid",
  "bill.issued",
  "payment.posted",
  "expense_claim.approved",
  "expense_claim.posted",
  "payroll_run.finalized",
  "tax_return.finalized",
] as const;

export type WebhookEventType = (typeof SUPPORTED_WEBHOOK_EVENTS)[number];

export interface WebhookEnvelope<T = Record<string, unknown>> {
  id: string;
  event: WebhookEventType;
  organizationId: string;
  companyId?: string;
  timestamp: string;
  data: T;
}

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("hex")}`;
}

export function signWebhookPayload(params: {
  payload: string;
  secret: string;
  timestamp: string;
}): string {
  const signedContent = `${params.timestamp}.${params.payload}`;
  const digest = createHmac("sha256", params.secret).update(signedContent).digest("hex");
  return `t=${params.timestamp},v1=${digest}`;
}

export function verifyWebhookSignature(params: {
  payload: string;
  secret: string;
  signatureHeader: string;
  toleranceSeconds?: number;
}): boolean {
  const parts = Object.fromEntries(
    params.signatureHeader.split(",").map((kv) => {
      const idx = kv.indexOf("=");
      return idx === -1 ? ["", ""] : [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()];
    })
  );
  const timestamp = parts.t;
  const sig = parts.v1;
  if (!timestamp || !sig) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  const tolerance = params.toleranceSeconds ?? 300;
  if (Math.abs(Math.floor(Date.now() / 1000) - tsNum) > tolerance) {
    return false;
  }

  const expected = createHmac("sha256", params.secret)
    .update(`${timestamp}.${params.payload}`)
    .digest("hex");

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
