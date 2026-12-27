import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  approveAndPostTaxAdjustment,
  createTaxAdjustment,
  listTaxAdjustments,
  listTaxTransactions,
} from "@/server/tax/register-returns-service";

const txActionSchema = z.union([
  z.object({
    action: z.literal("create_adjustment"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    jurisdictionId: z.string().uuid().optional().nullable(),
    taxPeriodId: z.string().uuid().optional().nullable(),
    adjustmentType: z.enum(["OUTPUT_TAX", "INPUT_TAX", "PRIOR_PERIOD", "ROUNDING", "CORRECTION"]),
    direction: z.enum(["INCREASE_LIABILITY", "DECREASE_LIABILITY"]),
    adjustmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    taxableAmount: z.union([z.string(), z.number()]).optional(),
    taxAmount: z.union([z.string(), z.number()]),
    taxAccountId: z.string().uuid(),
    offsetAccountId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("approve_adjustment"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    adjustmentId: z.string().uuid(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("tax.view", { organizationId, companyId });
    const direction = url.searchParams.get("direction") || undefined;
    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;

    const [transactions, adjustments] = await Promise.all([
      listTaxTransactions({ companyId, direction, startDate, endDate }),
      listTaxAdjustments(companyId),
    ]);

    return NextResponse.json({ transactions, adjustments, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = txActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid tax adjustment payload.");
    }

    const d = parsed.data;
    if (d.action === "create_adjustment") {
      const ctx = await requirePermission("tax.adjustments.create", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const adjustment = await createTaxAdjustment({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ adjustment, correlationId }, { status: 201 });
    }

    if (d.action !== "approve_adjustment") {
      throw new ValidationError("Unsupported tax adjustment action.");
    }
    const ctx = await requirePermission("tax.adjustments.approve", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const adjustment = await approveAndPostTaxAdjustment({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      adjustmentId: d.adjustmentId,
    });
    return NextResponse.json({ adjustment, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
