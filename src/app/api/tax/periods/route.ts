import { NextResponse } from "next/server";
import { z } from "zod";
import { TAX_REPORTING_FREQUENCIES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createTaxPeriod,
  listTaxPeriods,
  reopenTaxPeriod,
} from "@/server/tax/register-returns-service";

const periodActionSchema = z.union([
  z.object({
    action: z.literal("create_period"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    jurisdictionId: z.string().uuid(),
    periodKey: z.string().trim().min(2).max(40),
    frequency: z.enum(TAX_REPORTING_FREQUENCIES),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    filingDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal("reopen_period"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodId: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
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
    const periods = await listTaxPeriods(companyId);
    return NextResponse.json({ periods, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = periodActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid tax period payload.");
    }

    const d = parsed.data;
    if (d.action === "create_period") {
      const ctx = await requirePermission("tax.periods.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const period = await createTaxPeriod({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ period, correlationId }, { status: 201 });
    }

    if (d.action !== "reopen_period") {
      throw new ValidationError("Unsupported tax period action.");
    }
    const ctx = await requirePermission("tax.periods.reopen", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const period = await reopenTaxPeriod({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      periodId: d.periodId,
      reason: d.reason,
    });
    return NextResponse.json({ period, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
