import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import {
  closeAccountingPeriod,
  generateFiscalYearPeriods,
  getOrInitAccountingSettings,
  listAccountingPeriods,
  reopenAccountingPeriod,
  updateLockDates,
} from "@/server/accounting/periods-service";
import { requirePermission } from "@/server/auth/guards";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    fiscalYear: z.number().int().min(2000).max(2100),
  }),
  z.object({
    action: z.literal("close"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reopen"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("lock_dates"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    generalLockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    adminLockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");

    await requirePermission("accounting_periods.view", { organizationId, companyId });
    const [settings, periods] = await Promise.all([
      getOrInitAccountingSettings(companyId),
      listAccountingPeriods(companyId),
    ]);
    return NextResponse.json({ settings, periods, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid accounting period payload.");

    if (parsed.data.action === "generate") {
      const ctx = await requirePermission("accounting_periods.manage", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const periods = await generateFiscalYearPeriods({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        actorUserId: ctx.user.id,
        fiscalYear: parsed.data.fiscalYear,
      });
      return NextResponse.json({ periods, correlationId }, { status: 201 });
    }

    if (parsed.data.action === "close") {
      const ctx = await requirePermission("accounting_periods.close", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const period = await closeAccountingPeriod({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        periodId: parsed.data.periodId,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ period, correlationId });
    }

    if (parsed.data.action === "reopen") {
      const ctx = await requirePermission("accounting_periods.reopen", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const period = await reopenAccountingPeriod({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        periodId: parsed.data.periodId,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ period, correlationId });
    }

    const ctx = await requirePermission("accounting_periods.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const settings = await updateLockDates({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      generalLockDate: parsed.data.generalLockDate,
      adminLockDate: parsed.data.adminLockDate,
      fiscalYearStartMonth: parsed.data.fiscalYearStartMonth,
    });
    return NextResponse.json({ settings, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
