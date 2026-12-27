import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  completeReconciliation,
  reopenReconciliation,
} from "@/server/banking/reconciliation-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("complete"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reopen"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid reconciliation completion/reopen payload.");
    }

    if (parsed.data.action === "reopen") {
      const ctx = await requirePermission("bank_reconciliation.reopen", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const reconciliation = await reopenReconciliation({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        reconciliationId: id,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ reconciliation, correlationId });
    }

    const ctx = await requirePermission("bank_reconciliation.complete", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const reconciliation = await completeReconciliation({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      reconciliationId: id,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ reconciliation, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
