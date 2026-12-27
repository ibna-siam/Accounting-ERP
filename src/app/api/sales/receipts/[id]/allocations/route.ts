import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { allocatePayment, reversePaymentAllocation } from "@/server/payments/service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("allocate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    targetId: z.string().uuid(),
    amount: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
    allocationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    allocationId: z.string().uuid(),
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
      throw new ValidationError("Invalid receipt allocation payload.");
    }

    if (parsed.data.action === "reverse") {
      const ctx = await requirePermission("payments.reverse", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const allocation = await reversePaymentAllocation({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        actorUserId: ctx.user.id,
        allocationId: parsed.data.allocationId,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ allocation, correlationId });
    }

    const ctx = await requirePermission("payments.allocate", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const allocation = await allocatePayment({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      paymentId: id,
      targetId: parsed.data.targetId,
      amount: parsed.data.amount,
      allocationDate: parsed.data.allocationDate,
      idempotencyKey: parsed.data.idempotencyKey ?? `rcpt-alloc-${id}-${parsed.data.targetId}-${correlationId}`,
    });

    return NextResponse.json({ allocation, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
