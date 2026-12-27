import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  employeeExpenseProfiles,
  projectCostEntries,
  projects,
  projectTasks,
  projectTimesheets,
  type ProjectBillingMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { calculateProjectProfitability, calculateTimesheetAmounts } from "./engine";

export async function listProjectsOverview(companyId: string) {
  const db = getDb();
  const [projectRows, tasks, timesheets, costEntries] = await Promise.all([
    db.select().from(projects).where(eq(projects.companyId, companyId)).orderBy(asc(projects.code)),
    db.select().from(projectTasks).where(eq(projectTasks.companyId, companyId)),
    db
      .select({
        timesheet: projectTimesheets,
        employeeName: employeeExpenseProfiles.displayName,
        projectCode: projects.code,
      })
      .from(projectTimesheets)
      .innerJoin(
        employeeExpenseProfiles,
        eq(projectTimesheets.employeeProfileId, employeeExpenseProfiles.id)
      )
      .innerJoin(projects, eq(projectTimesheets.projectId, projects.id))
      .where(eq(projectTimesheets.companyId, companyId))
      .orderBy(desc(projectTimesheets.workDate))
      .limit(200),
    db
      .select()
      .from(projectCostEntries)
      .where(eq(projectCostEntries.companyId, companyId))
      .orderBy(desc(projectCostEntries.entryDate)),
  ]);

  const profitability = projectRows.map((p) => {
    const entries = costEntries.filter((e) => e.projectId === p.id);
    const sumType = (t: string) =>
      entries
        .filter((e) => e.costType === t)
        .reduce((acc, e) => acc.plus(toDecimal(e.amount)), toDecimal(0));

    const tsLabor = timesheets
      .filter((ts) => ts.timesheet.projectId === p.id && ts.timesheet.status === "APPROVED")
      .reduce((acc, ts) => acc.plus(toDecimal(ts.timesheet.laborCostAmount)), toDecimal(0));
    const unbilledHours = timesheets
      .filter(
        (ts) =>
          ts.timesheet.projectId === p.id &&
          ts.timesheet.isBillable &&
          ts.timesheet.status === "APPROVED"
      )
      .reduce((acc, ts) => acc.plus(toDecimal(ts.timesheet.hours)), toDecimal(0));

    const calc = calculateProjectProfitability({
      budgetAmount: p.budgetAmount,
      estimatedCost: p.estimatedCost,
      revenue: sumType("REVENUE"),
      directLabor: sumType("DIRECT_LABOR").plus(tsLabor),
      directMaterial: sumType("DIRECT_MATERIAL"),
      directExpenses: sumType("DIRECT_EXPENSE"),
      overhead: sumType("OVERHEAD"),
    });

    return {
      projectId: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      unbilledBillableHours: unbilledHours.toFixed(2),
      ...calc,
    };
  });

  return {
    projects: projectRows,
    tasks,
    timesheets,
    costEntries,
    profitability,
  };
}

export async function createProject(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  description?: string | null;
  customerContactId?: string | null;
  costCenterCode?: string | null;
  billingMethod?: ProjectBillingMethod;
  startDate: string;
  endDate?: string | null;
  budgetAmount?: string | number;
  estimatedCost?: string | number;
  currencyCode?: string;
}) {
  const code = params.code.trim().toUpperCase();
  const [dup] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.companyId, params.companyId), eq(projects.code, code)));
  if (dup) throw new ConflictError(`Project ${code} already exists.`);

  const [created] = await getDb()
    .insert(projects)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      description: params.description?.trim() ?? null,
      customerContactId: params.customerContactId ?? null,
      costCenterCode: params.costCenterCode?.trim() ?? null,
      billingMethod: params.billingMethod ?? "TIME_AND_MATERIAL",
      startDate: params.startDate,
      endDate: params.endDate ?? null,
      budgetAmount: toFixedMoney4(params.budgetAmount ?? 0),
      estimatedCost: toFixedMoney4(params.estimatedCost ?? 0),
      currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
      status: "ACTIVE",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "projects.created",
    targetType: "project",
    targetId: created.id,
    metadata: { code: created.code, name: created.name },
  });

  return created;
}

export async function createProjectTask(params: {
  companyId: string;
  projectId: string;
  code: string;
  name: string;
  isBillable?: boolean;
  hourlyBillingRate?: string | number;
  estimatedHours?: string | number;
}) {
  const [created] = await getDb()
    .insert(projectTasks)
    .values({
      companyId: params.companyId,
      projectId: params.projectId,
      code: params.code.trim().toUpperCase(),
      name: params.name.trim(),
      isBillable: params.isBillable ?? true,
      hourlyBillingRate: toFixedMoney4(params.hourlyBillingRate ?? 0),
      estimatedHours: toDecimal(params.estimatedHours ?? 0).toFixed(2),
    })
    .returning();
  return created;
}

export async function logProjectTimesheet(params: {
  companyId: string;
  actorUserId: string;
  projectId: string;
  taskId?: string | null;
  employeeProfileId: string;
  workDate: string;
  hours: string | number;
  isBillable?: boolean;
  billingRate?: string | number;
  costRate?: string | number;
  notes?: string | null;
}) {
  const calc = calculateTimesheetAmounts({
    hours: params.hours,
    billingRate: params.billingRate ?? 0,
    costRate: params.costRate ?? 0,
    isBillable: params.isBillable ?? true,
  });

  const [created] = await getDb()
    .insert(projectTimesheets)
    .values({
      companyId: params.companyId,
      projectId: params.projectId,
      taskId: params.taskId ?? null,
      employeeProfileId: params.employeeProfileId,
      workDate: params.workDate,
      hours: calc.hours,
      isBillable: params.isBillable ?? true,
      billingRate: toFixedMoney4(params.billingRate ?? 0),
      costRate: toFixedMoney4(params.costRate ?? 0),
      billableAmount: calc.billableAmount,
      laborCostAmount: calc.laborCostAmount,
      notes: params.notes?.trim() ?? null,
      status: "SUBMITTED",
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created;
}

export async function approveProjectTimesheet(params: {
  companyId: string;
  actorUserId: string;
  timesheetId: string;
  decision: "APPROVE" | "REJECT";
}) {
  const db = getDb();
  const [ts] = await db
    .select()
    .from(projectTimesheets)
    .where(
      and(
        eq(projectTimesheets.id, params.timesheetId),
        eq(projectTimesheets.companyId, params.companyId)
      )
    );
  if (!ts) throw new NotFoundError("Timesheet entry not found.");
  if (ts.status !== "SUBMITTED" && ts.status !== "DRAFT") {
    throw new ConflictError(`Timesheet is already ${ts.status}.`);
  }

  const [updated] = await db
    .update(projectTimesheets)
    .set({
      status: params.decision === "APPROVE" ? "APPROVED" : "REJECTED",
      approvedByUserId: params.actorUserId,
    })
    .where(eq(projectTimesheets.id, ts.id))
    .returning();
  return updated;
}

export async function recordProjectCostEntry(params: {
  companyId: string;
  actorUserId: string;
  projectId: string;
  costType: "DIRECT_LABOR" | "DIRECT_MATERIAL" | "DIRECT_EXPENSE" | "OVERHEAD" | "REVENUE";
  sourceType?: "TIMESHEET" | "SUPPLIER_BILL" | "EXPENSE_CLAIM" | "INVENTORY" | "INVOICE" | "MANUAL";
  sourceId?: string | null;
  entryDate: string;
  description: string;
  amount: string | number;
}) {
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) throw new ValidationError("Project cost/revenue amount must be greater than zero.");

  const [created] = await getDb()
    .insert(projectCostEntries)
    .values({
      companyId: params.companyId,
      projectId: params.projectId,
      costType: params.costType,
      sourceType: params.sourceType ?? "MANUAL",
      sourceId: params.sourceId ?? null,
      entryDate: params.entryDate,
      description: params.description.trim(),
      amount: toFixedMoney4(amt),
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created;
}
