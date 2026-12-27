import { NextResponse } from "next/server";
import { z } from "zod";
import { PAYROLL_COMPONENT_TYPES, PAYROLL_FREQUENCIES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createAndCalculatePayrollRun,
  createPayrollComponent,
  listPayrollOverview,
  transitionPayrollRun,
  updatePayrollSettings,
  upsertEmployeeCompensation,
} from "@/server/enterprise/payroll-service";

const payrollActionSchema = z.union([
  z.object({
    action: z.literal("update_settings"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    defaultFrequency: z.enum(PAYROLL_FREQUENCIES).optional(),
    salaryExpenseAccountId: z.string().uuid().optional().nullable(),
    salaryPayableAccountId: z.string().uuid().optional().nullable(),
    taxPayableAccountId: z.string().uuid().optional().nullable(),
    employerContributionExpenseAccountId: z.string().uuid().optional().nullable(),
    employerContributionPayableAccountId: z.string().uuid().optional().nullable(),
    allowSelfApproval: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("create_component"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(120),
    componentType: z.enum(PAYROLL_COMPONENT_TYPES),
    calculationMode: z.enum(["FIXED", "PERCENT_OF_BASIC"]).optional(),
    defaultValue: z.union([z.string(), z.number()]).optional(),
    glAccountId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("add_compensation"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    employeeProfileId: z.string().uuid(),
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    payFrequency: z.enum(PAYROLL_FREQUENCIES).optional(),
    currencyCode: z.string().trim().length(3).optional(),
    basicSalary: z.union([z.string(), z.number()]),
    allowancesAmount: z.union([z.string(), z.number()]).optional(),
    deductionsAmount: z.union([z.string(), z.number()]).optional(),
    taxWithholdingPercent: z.union([z.string(), z.number()]).optional(),
    employerContributionPercent: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    action: z.literal("create_run"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodKey: z.string().trim().min(4).max(32),
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    payDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.enum(["approve", "finalize", "pay", "reverse", "cancel"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    runId: z.string().uuid(),
    cashBankAccountId: z.string().uuid().optional(),
    idempotencyKey: z.string().trim().max(128).optional(),
    reason: z.string().trim().max(400).optional(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");
    await requirePermission("payroll.view", { organizationId, companyId });
    const data = await listPayrollOverview(companyId);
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
    const parsed = payrollActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid payroll payload.");
    const d = parsed.data;

    if (d.action === "update_settings") {
      const ctx = await requirePermission("payroll.manage", { organizationId: d.organizationId, companyId: d.companyId });
      const settings = await updatePayrollSettings({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ settings, correlationId });
    }
    if (d.action === "create_component") {
      await requirePermission("payroll.manage", { organizationId: d.organizationId, companyId: d.companyId });
      const component = await createPayrollComponent(d);
      return NextResponse.json({ component, correlationId }, { status: 201 });
    }
    if (d.action === "add_compensation") {
      const ctx = await requirePermission("payroll.manage", { organizationId: d.organizationId, companyId: d.companyId });
      const compensation = await upsertEmployeeCompensation({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ compensation, correlationId }, { status: 201 });
    }
    if (d.action === "create_run") {
      const ctx = await requirePermission("payroll.manage", { organizationId: d.organizationId, companyId: d.companyId });
      const run = await createAndCalculatePayrollRun({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ run, correlationId }, { status: 201 });
    }
    const ctx = await requirePermission("payroll.approve", { organizationId: d.organizationId, companyId: d.companyId });
    const run = await transitionPayrollRun({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ run, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
