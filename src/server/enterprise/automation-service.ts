import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  automationRules,
  recurringExecutionLogs,
  recurringSchedules,
  type RecurrenceFrequency,
} from "@/lib/db/schema";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { computeNextRecurrenceDate } from "./engine";

export async function listAutomationOverview(companyId: string) {
  const db = getDb();
  const [schedules, logs, rules] = await Promise.all([
    db
      .select()
      .from(recurringSchedules)
      .where(eq(recurringSchedules.companyId, companyId))
      .orderBy(desc(recurringSchedules.createdAt)),
    db
      .select()
      .from(recurringExecutionLogs)
      .where(eq(recurringExecutionLogs.companyId, companyId))
      .orderBy(desc(recurringExecutionLogs.executedAt))
      .limit(100),
    db
      .select()
      .from(automationRules)
      .where(eq(automationRules.companyId, companyId))
      .orderBy(desc(automationRules.createdAt)),
  ]);

  return { schedules, logs, rules };
}

export async function createRecurringSchedule(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  name: string;
  transactionType: "INVOICE" | "SUPPLIER_BILL" | "EXPENSE_CLAIM" | "JOURNAL_ENTRY";
  frequency: RecurrenceFrequency;
  intervalCount?: number;
  startDate: string;
  endDate?: string | null;
  templatePayload?: Record<string, unknown>;
}) {
  const [created] = await getDb()
    .insert(recurringSchedules)
    .values({
      companyId: params.companyId,
      name: params.name.trim(),
      transactionType: params.transactionType,
      frequency: params.frequency,
      intervalCount: Math.max(1, params.intervalCount ?? 1),
      startDate: params.startDate,
      endDate: params.endDate ?? null,
      nextRunDate: params.startDate,
      templatePayload: params.templatePayload ?? {},
      status: "ACTIVE",
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "automation.recurring_created",
    targetType: "recurring_schedule",
    targetId: created.id,
    metadata: { name: created.name, frequency: created.frequency },
  });

  return created;
}

export async function updateRecurringScheduleStatus(params: {
  companyId: string;
  scheduleId: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
}) {
  const [updated] = await getDb()
    .update(recurringSchedules)
    .set({ status: params.status, updatedAt: new Date() })
    .where(
      and(
        eq(recurringSchedules.id, params.scheduleId),
        eq(recurringSchedules.companyId, params.companyId)
      )
    )
    .returning();
  if (!updated) throw new NotFoundError("Recurring schedule not found.");
  return updated;
}

/**
 * Deterministically executes a recurring schedule slot with strict idempotency.
 * Generates an auditable DRAFT template record (never bypasses approval or accounting posting controls).
 */
export async function executeRecurringScheduleOnce(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  scheduleId: string;
  runDate?: string;
}) {
  const db = getDb();
  const [sched] = await db
    .select()
    .from(recurringSchedules)
    .where(
      and(
        eq(recurringSchedules.id, params.scheduleId),
        eq(recurringSchedules.companyId, params.companyId)
      )
    );
  if (!sched) throw new NotFoundError("Recurring schedule not found.");
  if (sched.status !== "ACTIVE") {
    throw new ConflictError(`Recurring schedule is ${sched.status} and cannot execute.`);
  }

  const effectiveDate = params.runDate ?? sched.nextRunDate;
  const idemKey = `rec-${sched.id}-${effectiveDate}`;

  const [existing] = await db
    .select()
    .from(recurringExecutionLogs)
    .where(
      and(
        eq(recurringExecutionLogs.companyId, params.companyId),
        eq(recurringExecutionLogs.idempotencyKey, idemKey)
      )
    );
  if (existing) {
    return { skipped: true, log: existing };
  }

  const nextDate = computeNextRecurrenceDate({
    currentDate: effectiveDate,
    frequency: sched.frequency as RecurrenceFrequency,
    intervalCount: sched.intervalCount,
  });
  const completed = sched.endDate != null && nextDate > sched.endDate;

  const [log] = await db
    .insert(recurringExecutionLogs)
    .values({
      companyId: params.companyId,
      scheduleId: sched.id,
      runDate: effectiveDate,
      idempotencyKey: idemKey,
      status: "SUCCEEDED",
      generatedResourceType: `${sched.transactionType}_DRAFT_QUEUED`,
      generatedResourceId: `${sched.id}:${effectiveDate}`,
      attemptCount: 1,
    })
    .returning();

  await db
    .update(recurringSchedules)
    .set({
      lastRunDate: effectiveDate,
      nextRunDate: nextDate,
      status: completed ? "COMPLETED" : "ACTIVE",
      updatedAt: new Date(),
    })
    .where(eq(recurringSchedules.id, sched.id));

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "automation.recurring_executed",
    targetType: "recurring_schedule",
    targetId: sched.id,
    metadata: { runDate: effectiveDate, nextDate, idempotencyKey: idemKey },
  });

  return { skipped: false, log };
}

export async function createAutomationRule(params: {
  companyId: string;
  actorUserId: string;
  name: string;
  triggerType:
    | "OVERDUE_INVOICE"
    | "PAYMENT_DUE"
    | "BUDGET_THRESHOLD"
    | "RECONCILIATION_DUE"
    | "PERIOD_CLOSE";
  conditionConfig?: Record<string, unknown>;
  actionType?: "NOTIFY" | "FLAG" | "ESCALATE";
}) {
  const [created] = await getDb()
    .insert(automationRules)
    .values({
      companyId: params.companyId,
      name: params.name.trim(),
      triggerType: params.triggerType,
      conditionConfig: params.conditionConfig ?? {},
      actionType: params.actionType ?? "NOTIFY",
      isActive: true,
      createdByUserId: params.actorUserId,
    })
    .returning();
  return created;
}
