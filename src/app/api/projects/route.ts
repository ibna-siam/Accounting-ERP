import { NextResponse } from "next/server";
import { z } from "zod";
import { PROJECT_BILLING_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  approveProjectTimesheet,
  createProject,
  createProjectTask,
  listProjectsOverview,
  logProjectTimesheet,
  recordProjectCostEntry,
} from "@/server/enterprise/projects-service";

const projectActionSchema = z.union([
  z.object({
    action: z.literal("create_project"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(400).optional().nullable(),
    customerContactId: z.string().uuid().optional().nullable(),
    costCenterCode: z.string().trim().max(60).optional().nullable(),
    billingMethod: z.enum(PROJECT_BILLING_METHODS).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    budgetAmount: z.union([z.string(), z.number()]).optional(),
    estimatedCost: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    action: z.literal("create_task"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    projectId: z.string().uuid(),
    code: z.string().trim().min(1).max(32),
    name: z.string().trim().min(2).max(160),
    isBillable: z.boolean().optional(),
    hourlyBillingRate: z.union([z.string(), z.number()]).optional(),
    estimatedHours: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    action: z.literal("log_timesheet"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    projectId: z.string().uuid(),
    taskId: z.string().uuid().optional().nullable(),
    employeeProfileId: z.string().uuid(),
    workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    hours: z.union([z.string(), z.number()]),
    isBillable: z.boolean().optional(),
    billingRate: z.union([z.string(), z.number()]).optional(),
    costRate: z.union([z.string(), z.number()]).optional(),
    notes: z.string().trim().max(400).optional().nullable(),
  }),
  z.object({
    action: z.literal("approve_timesheet"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    timesheetId: z.string().uuid(),
    decision: z.enum(["APPROVE", "REJECT"]),
  }),
  z.object({
    action: z.literal("record_cost"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    projectId: z.string().uuid(),
    costType: z.enum(["DIRECT_LABOR", "DIRECT_MATERIAL", "DIRECT_EXPENSE", "OVERHEAD", "REVENUE"]),
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    description: z.string().trim().min(2).max(300),
    amount: z.union([z.string(), z.number()]),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");
    await requirePermission("projects.view", { organizationId, companyId });
    const data = await listProjectsOverview(companyId);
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
    const parsed = projectActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid project accounting payload.");
    const d = parsed.data;
    const ctx = await requirePermission("projects.manage", { organizationId: d.organizationId, companyId: d.companyId });

    if (d.action === "create_project") {
      const project = await createProject({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ project, correlationId }, { status: 201 });
    }
    if (d.action === "create_task") {
      const task = await createProjectTask(d);
      return NextResponse.json({ task, correlationId }, { status: 201 });
    }
    if (d.action === "log_timesheet") {
      const timesheet = await logProjectTimesheet({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ timesheet, correlationId }, { status: 201 });
    }
    if (d.action === "approve_timesheet") {
      const timesheet = await approveProjectTimesheet({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ timesheet, correlationId });
    }
    const costEntry = await recordProjectCostEntry({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ costEntry, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
