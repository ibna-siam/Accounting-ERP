import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  listVatGstReturns,
  prepareVatGstReturnDraft,
  transitionVatGstReturn,
} from "@/server/tax/register-returns-service";

const returnActionSchema = z.union([
  z.object({
    action: z.literal("prepare"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    taxPeriodId: z.string().uuid(),
  }),
  z.object({
    action: z.enum(["review", "approve", "finalize"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    returnId: z.string().uuid(),
    reviewerNotes: z.string().trim().max(500).optional().nullable(),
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
    const returns = await listVatGstReturns(companyId);
    return NextResponse.json({ returns, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = returnActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid VAT/GST return payload.");
    }

    const d = parsed.data;
    if (d.action === "prepare") {
      const ctx = await requirePermission("tax.returns.prepare", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const taxReturn = await prepareVatGstReturnDraft({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        taxPeriodId: d.taxPeriodId,
      });
      return NextResponse.json({ taxReturn, correlationId }, { status: 201 });
    }

    const perm = d.action === "review" ? "tax.returns.prepare" : "tax.returns.approve";
    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const taxReturn = await transitionVatGstReturn({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      returnId: d.returnId,
      action: d.action,
      reviewerNotes: d.reviewerNotes,
    });
    return NextResponse.json({ taxReturn, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
