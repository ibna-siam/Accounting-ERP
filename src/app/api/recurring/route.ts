import { NextResponse } from "next/server";
import { z } from "zod";
import { RECURRENCE_FREQUENCIES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createAutomationRule,
  createRecurringSchedule,
  executeRecurringScheduleOnce,
  listAutomationOverview,
  updateRecurringScheduleStatus,
} from "@/server/enterprise/automation-service";

const automationActionSchema = z.union([
  z.object({
    action: z.literal("create_schedule"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    name: z.string().trim().min(2).max(160),
    transactionType: z.enum(["INVOICE", "SUPPLIER_BILL", "EXPENSE_CLAIM", "JOURNAL_ENTRY"]),
    frequency: z.enum(RECURRENCE_FREQUENCIES),
    intervalCount: z.number().int().min(1).max(365).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  }),
  z.object({
    action: z.literal("set_status"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    scheduleId: z.string().uuid(),
    status: z.enum(["ACTIVE", "PAUSED", "CANCELLED"]),
  }),
  z.object({
    action: z.literal("execute_once"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    scheduleId: z.string().uuid(),
    runDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  z.object({
    action: z.literal("create_rule"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    name: z.string().trim().min(2).max(160),
    triggerType: z.enum([
      "OVERDUE_INVOICE",
      "PAYMENT_DUE",
      "BUDGET_THRESHOLD",
      "RECONCILIATION_DUE",
      "PERIOD_CLOSE",
    ]),
    actionType: z.enum(["NOTIFY", "FLAG", "ESCALATE"]).optional(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");
    await requirePermission("automation.view", { organizationId, companyId });
    const data = await listAutomationOverview(companyId);
    return NextResponse.json({ ...data, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = automationActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid recurring automation payload.");
    const d = parsed.data;
    const ctx = await requirePermission("automation.manage", { organizationId: d.organizationId, companyId: d.companyId });

    if (d.action === "create_schedule") {
      const schedule = await createRecurringSchedule({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ schedule, correlationId }, { status: 201 });
    }
    if (d.action === "set_status") {
      const schedule = await updateRecurringScheduleStatus(d);
      return NextResponse.json({ schedule, correlationId });
    }
    if (d.action === "execute_once") {
      const result = await executeRecurringScheduleOnce({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ ...result, correlationId }, { status: 201 });
    }
    const rule = await createAutomationRule({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ rule, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
