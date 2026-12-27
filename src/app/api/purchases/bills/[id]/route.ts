import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getSupplierBillDetail,
  issueSupplierBill,
  voidSupplierBill,
} from "@/server/purchases/bills-service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("issue"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
    budgetOverrideReason: z.string().trim().min(3).max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("void"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("purchases.view", { organizationId, companyId });
    const bill = await getSupplierBillDetail({ companyId, billId: id });

    return NextResponse.json({ bill, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid supplier bill action payload.");
    }

    if (parsed.data.action === "issue") {
      const ctx = await requirePermission("purchases.issue", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const bill = await issueSupplierBill({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        billId: id,
        actorUserId: ctx.user.id,
        idempotencyKey: parsed.data.idempotencyKey ?? `bill-issue-${id}`,
        budgetOverrideReason: parsed.data.budgetOverrideReason ?? null,
        canOverrideBudgetControl: ctx.permissions.has("budgets.control.override"),
      });
      return NextResponse.json({ bill, correlationId });
    }

    const ctx = await requirePermission("purchases.void", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const bill = await voidSupplierBill({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      billId: id,
      actorUserId: ctx.user.id,
      reason: parsed.data.reason,
      reversalDate: parsed.data.reversalDate,
      idempotencyKey: parsed.data.idempotencyKey ?? `bill-void-${id}`,
    });
    return NextResponse.json({ bill, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
