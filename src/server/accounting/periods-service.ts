import "server-only";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { accountingPeriods, accountingSettings } from "@/lib/db/schema";
import { AuthorizationError, ConflictError, NotFoundError, PeriodLockedError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";

export function validatePostingDateAgainstLocks(params: {
  transactionDate: string;
  generalLockDate?: string | null;
  adminLockDate?: string | null;
  periodStatus?: string | null;
  hasElevatedPeriodPermission: boolean;
}) {
  if (params.periodStatus && params.periodStatus !== "OPEN") {
    throw new PeriodLockedError(`Accounting period is ${params.periodStatus}; posting is prohibited.`);
  }
  if (params.adminLockDate && params.transactionDate <= params.adminLockDate) {
    throw new PeriodLockedError(`Transaction date ${params.transactionDate} is on or before the elevated lock date (${params.adminLockDate}).`);
  }
  if (
    params.generalLockDate &&
    params.transactionDate <= params.generalLockDate &&
    !params.hasElevatedPeriodPermission
  ) {
    throw new PeriodLockedError(`Transaction date ${params.transactionDate} is on or before the general lock date (${params.generalLockDate}).`);
  }
}

export async function getOrInitAccountingSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(accountingSettings)
    .where(eq(accountingSettings.companyId, companyId));

  if (existing) return existing;

  const [created] = await executor
    .insert(accountingSettings)
    .values({ companyId, fiscalYearStartMonth: 1, timezone: "UTC" })
    .returning();
  return created;
}

export async function updateLockDates(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  generalLockDate?: string | null;
  adminLockDate?: string | null;
  fiscalYearStartMonth?: number;
}) {
  if (
    params.generalLockDate &&
    params.adminLockDate &&
    params.adminLockDate > params.generalLockDate
  ) {
    throw new ValidationError("Elevated admin lock date cannot be later than general lock date.");
  }

  return withTransaction(async (tx) => {
    const current = await getOrInitAccountingSettings(params.companyId, tx);
    const [updated] = await tx
      .update(accountingSettings)
      .set({
        ...(params.generalLockDate !== undefined ? { generalLockDate: params.generalLockDate } : {}),
        ...(params.adminLockDate !== undefined ? { adminLockDate: params.adminLockDate } : {}),
        ...(params.fiscalYearStartMonth !== undefined
          ? { fiscalYearStartMonth: params.fiscalYearStartMonth }
          : {}),
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(accountingSettings.id, current.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "accounting_lock_dates.updated",
        targetType: "accounting_settings",
        targetId: updated.id,
        metadata: {
          generalLockDate: updated.generalLockDate,
          adminLockDate: updated.adminLockDate,
        },
      },
      tx
    );

    return updated;
  });
}

export async function generateFiscalYearPeriods(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  fiscalYear: number;
  startMonth?: number;
}) {
  return withTransaction(async (tx) => {
    const settings = await getOrInitAccountingSettings(params.companyId, tx);
    const startMonth = params.startMonth ?? settings.fiscalYearStartMonth;
    const createdPeriods = [];

    for (let i = 0; i < 12; i++) {
      const mIndex = (startMonth - 1 + i) % 12;
      const yearOffset = Math.floor((startMonth - 1 + i) / 12);
      const y = params.fiscalYear + yearOffset;
      const start = new Date(Date.UTC(y, mIndex, 1));
      const end = new Date(Date.UTC(y, mIndex + 1, 0));
      const periodStart = start.toISOString().slice(0, 10);
      const periodEnd = end.toISOString().slice(0, 10);
      const name = start.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

      const [existing] = await tx
        .select()
        .from(accountingPeriods)
        .where(
          and(
            eq(accountingPeriods.companyId, params.companyId),
            eq(accountingPeriods.periodStart, periodStart),
            eq(accountingPeriods.periodEnd, periodEnd)
          )
        );
      if (existing) {
        createdPeriods.push(existing);
        continue;
      }

      const [inserted] = await tx
        .insert(accountingPeriods)
        .values({
          companyId: params.companyId,
          name,
          fiscalYear: params.fiscalYear,
          periodStart,
          periodEnd,
          status: "OPEN",
        })
        .returning();
      createdPeriods.push(inserted);
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "accounting_periods.generated",
        targetType: "accounting_period",
        metadata: { fiscalYear: params.fiscalYear, count: createdPeriods.length },
      },
      tx
    );

    return createdPeriods;
  });
}

export async function closeAccountingPeriod(params: {
  organizationId: string;
  companyId: string;
  periodId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [period] = await tx
      .select()
      .from(accountingPeriods)
      .where(and(eq(accountingPeriods.id, params.periodId), eq(accountingPeriods.companyId, params.companyId)));

    if (!period) throw new NotFoundError("Accounting period not found.");
    if (period.status !== "OPEN") {
      throw new ConflictError(`Period is already ${period.status}.`);
    }

    const [updated] = await tx
      .update(accountingPeriods)
      .set({
        status: "CLOSED",
        closedByUserId: params.actorUserId,
        closedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(accountingPeriods.id, period.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "accounting_period.closed",
        targetType: "accounting_period",
        targetId: updated.id,
        metadata: { name: updated.name, periodStart: updated.periodStart, periodEnd: updated.periodEnd },
      },
      tx
    );

    return updated;
  });
}

export async function reopenAccountingPeriod(params: {
  organizationId: string;
  companyId: string;
  periodId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [period] = await tx
      .select()
      .from(accountingPeriods)
      .where(and(eq(accountingPeriods.id, params.periodId), eq(accountingPeriods.companyId, params.companyId)));

    if (!period) throw new NotFoundError("Accounting period not found.");
    if (period.status === "LOCKED") {
      throw new AuthorizationError("Hard-locked periods cannot be reopened without unlocking.");
    }
    if (period.status === "OPEN") {
      throw new ConflictError("Accounting period is already OPEN.");
    }

    const [updated] = await tx
      .update(accountingPeriods)
      .set({
        status: "OPEN",
        reopenedByUserId: params.actorUserId,
        reopenedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(accountingPeriods.id, period.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "accounting_period.reopened",
        targetType: "accounting_period",
        targetId: updated.id,
        metadata: { name: updated.name },
      },
      tx
    );

    return updated;
  });
}

export async function listAccountingPeriods(companyId: string) {
  return getDb()
    .select()
    .from(accountingPeriods)
    .where(eq(accountingPeriods.companyId, companyId))
    .orderBy(asc(accountingPeriods.periodStart));
}

export async function assertDatePostingAllowed(
  tx: DbTransaction,
  params: {
    companyId: string;
    transactionDate: string;
    hasElevatedPeriodPermission: boolean;
  }
) {
  const settings = await getOrInitAccountingSettings(params.companyId, tx);
  const [matchingPeriod] = await tx
    .select()
    .from(accountingPeriods)
    .where(
      and(
        eq(accountingPeriods.companyId, params.companyId),
        lte(accountingPeriods.periodStart, params.transactionDate),
        gte(accountingPeriods.periodEnd, params.transactionDate)
      )
    );

  validatePostingDateAgainstLocks({
    transactionDate: params.transactionDate,
    generalLockDate: settings.generalLockDate,
    adminLockDate: settings.adminLockDate,
    periodStatus: matchingPeriod?.status ?? null,
    hasElevatedPeriodPermission: params.hasElevatedPeriodPermission,
  });

  return matchingPeriod ?? null;
}
