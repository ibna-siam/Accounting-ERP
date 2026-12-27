import "server-only";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  budgetControlOverrides,
  budgetLines,
  budgets,
  budgetSettings,
  journalEntries,
  journalLines,
  type BudgetControlMode,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";
import { evaluateBudgetVariance } from "./calculations";

export async function getOrInitBudgetSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(budgetSettings)
    .where(eq(budgetSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await executor
    .insert(budgetSettings)
    .values({ companyId })
    .returning();
  return created;
}

export async function allocateNextBudgetCode(tx: DbTransaction, companyId: string): Promise<string> {
  await getOrInitBudgetSettings(companyId, tx);
  const [row] = await tx
    .update(budgetSettings)
    .set({
      nextBudgetNumber: sql`${budgetSettings.nextBudgetNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(budgetSettings.companyId, companyId))
    .returning({
      prefix: budgetSettings.budgetPrefix,
      allocated: sql<number>`${budgetSettings.nextBudgetNumber} - 1`,
    });
  return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
}

export async function updateBudgetSettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  defaultFrequency?: "MONTHLY" | "ANNUAL";
  warningThresholdPercent?: string | number;
  criticalThresholdPercent?: string | number;
  controlMode?: BudgetControlMode;
  requireApproval?: boolean;
  allowSelfApproval?: boolean;
}) {
  return withTransaction(async (tx) => {
    const current = await getOrInitBudgetSettings(params.companyId, tx);
    const warn =
      params.warningThresholdPercent !== undefined
        ? toDecimal(params.warningThresholdPercent)
        : toDecimal(current.warningThresholdPercent);
    const crit =
      params.criticalThresholdPercent !== undefined
        ? toDecimal(params.criticalThresholdPercent)
        : toDecimal(current.criticalThresholdPercent);

    if (warn.lte(0) || crit.lte(0) || warn.gt(crit)) {
      throw new ValidationError("Warning threshold must be positive and less than or equal to critical threshold.");
    }

    const [updated] = await tx
      .update(budgetSettings)
      .set({
        ...(params.defaultFrequency ? { defaultFrequency: params.defaultFrequency } : {}),
        warningThresholdPercent: toFixedMoney4(warn),
        criticalThresholdPercent: toFixedMoney4(crit),
        ...(params.controlMode ? { controlMode: params.controlMode } : {}),
        ...(params.requireApproval !== undefined ? { requireApproval: params.requireApproval } : {}),
        ...(params.allowSelfApproval !== undefined ? { allowSelfApproval: params.allowSelfApproval } : {}),
        updatedByUserId: params.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(budgetSettings.id, current.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "budget_settings.updated",
        targetType: "budget_settings",
        targetId: updated.id,
        metadata: { controlMode: updated.controlMode, warn: updated.warningThresholdPercent, crit: updated.criticalThresholdPercent },
      },
      tx
    );

    return updated;
  });
}

export async function listBudgetOverrides(companyId: string) {
  return getDb()
    .select()
    .from(budgetControlOverrides)
    .where(eq(budgetControlOverrides.companyId, companyId))
    .orderBy(desc(budgetControlOverrides.createdAt))
    .limit(100);
}

export interface BudgetControlFinding {
  budgetId: string;
  budgetName: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  periodKey: string;
  budgetAmount: string;
  postedActual: string;
  incomingAmount: string;
  projectedActual: string;
  projectedUtilizationPercent: string | null;
  status: "WITHIN" | "APPROACHING" | "CRITICAL" | "OVER_BUDGET";
  blocked: boolean;
}

/**
 * Evaluates incoming expense lines (e.g., from Supplier Bill issuance) against
 * PUBLISHED company budgets for the transaction's YYYY-MM accounting period.
 */
export async function evaluateBudgetControlForLines(params: {
  companyId: string;
  transactionDate: string; // YYYY-MM-DD
  lines: Array<{ accountId: string; amount: string | number }>;
}): Promise<{
  controlMode: BudgetControlMode;
  hasBlockingBreach: boolean;
  findings: BudgetControlFinding[];
}> {
  const db = getDb();
  const settings = await getOrInitBudgetSettings(params.companyId);
  const periodKey = params.transactionDate.slice(0, 7);
  const periodStart = `${periodKey}-01`;
  const [y, m] = periodKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const periodEnd = `${periodKey}-${String(lastDay).padStart(2, "0")}`;

  const publishedBudgets = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.companyId, params.companyId), eq(budgets.status, "PUBLISHED")));

  if (publishedBudgets.length === 0 || params.lines.length === 0) {
    return { controlMode: settings.controlMode as BudgetControlMode, hasBlockingBreach: false, findings: [] };
  }

  const incomingByAcc = new Map<string, ReturnType<typeof toDecimal>>();
  for (const l of params.lines) {
    const amt = toDecimal(l.amount);
    if (amt.lte(0)) continue;
    incomingByAcc.set(l.accountId, (incomingByAcc.get(l.accountId) ?? toDecimal(0)).plus(amt));
  }
  const accountIds = Array.from(incomingByAcc.keys());
  if (accountIds.length === 0) {
    return { controlMode: settings.controlMode as BudgetControlMode, hasBlockingBreach: false, findings: [] };
  }

  const [coaRows, matchingBudgetLines, postedActualLines] = await Promise.all([
    db.select().from(accounts).where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, accountIds))),
    db
      .select()
      .from(budgetLines)
      .where(
        and(
          eq(budgetLines.companyId, params.companyId),
          inArray(budgetLines.budgetId, publishedBudgets.map((b) => b.id)),
          inArray(budgetLines.accountId, accountIds),
          eq(budgetLines.periodKey, periodKey)
        )
      ),
    db
      .select({
        accountId: journalLines.accountId,
        debitAmount: journalLines.debitAmount,
        creditAmount: journalLines.creditAmount,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalEntries.companyId, params.companyId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"]),
          gte(journalEntries.transactionDate, periodStart),
          lte(journalEntries.transactionDate, periodEnd),
          inArray(journalLines.accountId, accountIds)
        )
      ),
  ]);

  const coaById = new Map(coaRows.map((a) => [a.id, a]));
  const budgetById = new Map(publishedBudgets.map((b) => [b.id, b]));
  const postedByAcc = new Map<string, ReturnType<typeof toDecimal>>();
  for (const pl of postedActualLines) {
    const net = toDecimal(pl.debitAmount).minus(toDecimal(pl.creditAmount));
    postedByAcc.set(pl.accountId, (postedByAcc.get(pl.accountId) ?? toDecimal(0)).plus(net));
  }

  const findings: BudgetControlFinding[] = [];
  let hasBlockingBreach = false;

  for (const bl of matchingBudgetLines) {
    const acc = coaById.get(bl.accountId);
    if (!acc || acc.category !== "EXPENSE") continue;
    const bud = budgetById.get(bl.budgetId);
    if (!bud) continue;

    const postedActual = postedByAcc.get(bl.accountId) ?? toDecimal(0);
    const incoming = incomingByAcc.get(bl.accountId) ?? toDecimal(0);
    const projected = postedActual.plus(incoming);

    const evalRes = evaluateBudgetVariance({
      accountCategory: acc.category,
      budgetAmount: bl.budgetAmount,
      actualAmount: toFixedMoney4(projected),
      warningThresholdPercent: settings.warningThresholdPercent,
      criticalThresholdPercent: settings.criticalThresholdPercent,
    });

    const blocked = settings.controlMode === "BLOCKING" && evalRes.thresholdStatus === "OVER_BUDGET";
    if (blocked) hasBlockingBreach = true;

    findings.push({
      budgetId: bud.id,
      budgetName: bud.name,
      accountId: acc.id,
      accountCode: acc.code,
      accountName: acc.name,
      periodKey,
      budgetAmount: bl.budgetAmount,
      postedActual: toFixedMoney4(postedActual),
      incomingAmount: toFixedMoney4(incoming),
      projectedActual: toFixedMoney4(projected),
      projectedUtilizationPercent: evalRes.utilizationPercent,
      status: evalRes.thresholdStatus,
      blocked,
    });
  }

  return {
    controlMode: settings.controlMode as BudgetControlMode,
    hasBlockingBreach,
    findings,
  };
}

export async function recordBudgetOverride(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  sourceType: "SUPPLIER_BILL" | "MANUAL_JOURNAL" | "EXPENSE_CLAIM";
  sourceId: string;
  reason: string;
  findings: BudgetControlFinding[];
}) {
  const breached = params.findings.filter((f) => f.blocked);
  if (breached.length === 0) return;

  return withTransaction(async (tx) => {
    for (const f of breached) {
      await tx.insert(budgetControlOverrides).values({
        companyId: params.companyId,
        budgetId: f.budgetId,
        accountId: f.accountId,
        periodKey: f.periodKey,
        sourceType: params.sourceType,
        sourceId: params.sourceId,
        requestedAmount: f.incomingAmount,
        projectedUtilizationPercent: f.projectedUtilizationPercent ?? "100.0000",
        reason: params.reason.trim(),
        overriddenByUserId: params.actorUserId,
      });
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "budget_control.overridden",
        targetType: params.sourceType.toLowerCase(),
        targetId: params.sourceId,
        metadata: { reason: params.reason, overriddenAccounts: breached.map((b) => b.accountCode) },
      },
      tx
    );
  });
}
