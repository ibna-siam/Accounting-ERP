import "server-only";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  budgetLines,
  budgets,
  journalEntries,
  journalLines,
  type BudgetScenario,
  type BudgetStatus,
  type BudgetType,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  allocateByPercentages,
  allocateByWeights,
  allocateEqual,
  assertValidBudgetTransition,
  buildFiscalPeriodKeys,
  evaluateBudgetVariance,
  parseBudgetCsv,
} from "./calculations";
import { allocateNextBudgetCode, getOrInitBudgetSettings } from "./control-service";

export async function listBudgets(params: {
  companyId: string;
  fiscalYear?: number;
  status?: string;
}) {
  const rows = await getDb()
    .select()
    .from(budgets)
    .where(eq(budgets.companyId, params.companyId))
    .orderBy(desc(budgets.fiscalYear), desc(budgets.versionNumber), desc(budgets.createdAt));

  return rows.filter((r) => {
    if (params.fiscalYear && r.fiscalYear !== params.fiscalYear) return false;
    if (params.status && r.status !== params.status) return false;
    return true;
  });
}

export async function getBudgetDetail(params: { companyId: string; budgetId: string }) {
  const db = getDb();
  const [budget] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, params.budgetId), eq(budgets.companyId, params.companyId)));
  if (!budget) throw new NotFoundError("Budget not found in this company.");

  const lines = await db
    .select({
      id: budgetLines.id,
      accountId: budgetLines.accountId,
      accountCode: accounts.code,
      accountName: accounts.name,
      accountCategory: accounts.category,
      periodKey: budgetLines.periodKey,
      department: budgetLines.department,
      budgetAmount: budgetLines.budgetAmount,
      allocationMethod: budgetLines.allocationMethod,
      notes: budgetLines.notes,
    })
    .from(budgetLines)
    .innerJoin(accounts, eq(budgetLines.accountId, accounts.id))
    .where(and(eq(budgetLines.companyId, params.companyId), eq(budgetLines.budgetId, budget.id)))
    .orderBy(asc(accounts.code), asc(budgetLines.periodKey));

  return { ...budget, lines };
}

export async function createBudgetDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  name: string;
  description?: string | null;
  fiscalYear: number;
  startDate: string;
  endDate: string;
  budgetType?: BudgetType;
  scenario?: BudgetScenario;
  currencyCode?: string;
}) {
  if (params.endDate < params.startDate) {
    throw new ValidationError("Budget end date cannot precede start date.");
  }

  return withTransaction(async (tx) => {
    const budgetCode = await allocateNextBudgetCode(tx, params.companyId);
    const [created] = await tx
      .insert(budgets)
      .values({
        companyId: params.companyId,
        budgetCode,
        name: params.name.trim(),
        description: params.description ?? null,
        fiscalYear: params.fiscalYear,
        startDate: params.startDate,
        endDate: params.endDate,
        budgetType: params.budgetType ?? "OPERATING",
        scenario: params.scenario ?? "ORIGINAL",
        versionNumber: 1,
        status: "DRAFT",
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        totalBudgetAmount: "0.0000",
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "budget.created",
        targetType: "budget",
        targetId: created.id,
        metadata: { budgetCode: created.budgetCode, fiscalYear: created.fiscalYear, scenario: created.scenario },
      },
      tx
    );

    return created;
  });
}

async function recalculateBudgetTotal(
  tx: Parameters<Parameters<typeof withTransaction>[0]>[0],
  budgetId: string
) {
  const allLines = await tx
    .select({ amt: budgetLines.budgetAmount })
    .from(budgetLines)
    .where(eq(budgetLines.budgetId, budgetId));
  let total = toDecimal(0);
  for (const l of allLines) total = total.plus(toDecimal(l.amt));
  await tx
    .update(budgets)
    .set({ totalBudgetAmount: toFixedMoney4(total), updatedAt: new Date() })
    .where(eq(budgets.id, budgetId));
}

export async function upsertBudgetLines(params: {
  organizationId: string;
  companyId: string;
  budgetId: string;
  actorUserId: string;
  lines: Array<{
    accountId: string;
    periodKey: string;
    department?: string;
    budgetAmount: string | number;
    allocationMethod?: string;
    notes?: string | null;
  }>;
}) {
  return withTransaction(async (tx) => {
    const [budget] = await tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, params.budgetId), eq(budgets.companyId, params.companyId)))
      .for("update");
    if (!budget) throw new NotFoundError("Budget not found.");
    if (budget.status !== "DRAFT" && budget.status !== "REJECTED") {
      throw new ConflictError(`Published or submitted budgets cannot be silently modified (status: ${budget.status}).`);
    }

    const accIds = Array.from(new Set(params.lines.map((l) => l.accountId)));
    if (accIds.length > 0) {
      const validAccs = await tx
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, accIds)));
      if (validAccs.length !== accIds.length) {
        throw new ValidationError("One or more budget line accounts do not belong to this company.");
      }
    }

    for (const line of params.lines) {
      if (!/^\d{4}-\d{2}$/.test(line.periodKey)) {
        throw new ValidationError(`Invalid periodKey '${line.periodKey}'. Expected YYYY-MM.`);
      }
      const dept = (line.department ?? "").trim();
      const amtFixed = toFixedMoney4(toDecimal(line.budgetAmount));

      await tx
        .insert(budgetLines)
        .values({
          companyId: params.companyId,
          budgetId: budget.id,
          accountId: line.accountId,
          periodKey: line.periodKey,
          department: dept,
          budgetAmount: amtFixed,
          allocationMethod: line.allocationMethod ?? "MANUAL",
          notes: line.notes ?? null,
        })
        .onConflictDoUpdate({
          target: [budgetLines.budgetId, budgetLines.accountId, budgetLines.periodKey, budgetLines.department],
          set: {
            budgetAmount: amtFixed,
            allocationMethod: line.allocationMethod ?? "MANUAL",
            notes: line.notes ?? null,
            updatedAt: new Date(),
          },
        });
    }

    await recalculateBudgetTotal(tx, budget.id);
    return getBudgetDetail({ companyId: params.companyId, budgetId: budget.id });
  });
}

export async function allocateBudgetAnnualAmount(params: {
  organizationId: string;
  companyId: string;
  budgetId: string;
  accountId: string;
  department?: string;
  annualAmount: string | number;
  method: "EQUAL" | "PERCENTAGE" | "SEASONAL";
  percentages?: Array<string | number>;
  weights?: Array<string | number>;
  actorUserId: string;
}) {
  const db = getDb();
  const [budget] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, params.budgetId), eq(budgets.companyId, params.companyId)));
  if (!budget) throw new NotFoundError("Budget not found.");

  const periodKeys = buildFiscalPeriodKeys(budget.startDate, 12);
  let distributed;
  if (params.method === "PERCENTAGE") {
    distributed = allocateByPercentages(params.annualAmount, periodKeys, params.percentages ?? []);
  } else if (params.method === "SEASONAL") {
    distributed = allocateByWeights(params.annualAmount, periodKeys, params.weights ?? []);
  } else {
    distributed = allocateEqual(params.annualAmount, periodKeys);
  }

  return upsertBudgetLines({
    organizationId: params.organizationId,
    companyId: params.companyId,
    budgetId: budget.id,
    actorUserId: params.actorUserId,
    lines: distributed.map((d) => ({
      accountId: params.accountId,
      periodKey: d.periodKey,
      department: params.department ?? "",
      budgetAmount: d.amount,
      allocationMethod: params.method,
    })),
  });
}

export async function transitionBudgetLifecycle(params: {
  organizationId: string;
  companyId: string;
  budgetId: string;
  actorUserId: string;
  nextStatus: Exclude<BudgetStatus, "DRAFT">;
  reason?: string;
}) {
  return withTransaction(async (tx) => {
    const [budget] = await tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, params.budgetId), eq(budgets.companyId, params.companyId)))
      .for("update");
    if (!budget) throw new NotFoundError("Budget not found.");

    assertValidBudgetTransition(budget.status as BudgetStatus, params.nextStatus);

    if (params.nextStatus === "APPROVED") {
      const settings = await getOrInitBudgetSettings(params.companyId, tx);
      if (!settings.allowSelfApproval && budget.submittedByUserId === params.actorUserId) {
        throw new AuthorizationError("Separation of duties: users cannot approve a budget they submitted.");
      }
    }

    const now = new Date();
    const [updated] = await tx
      .update(budgets)
      .set({
        status: params.nextStatus,
        ...(params.nextStatus === "SUBMITTED" ? { submittedByUserId: params.actorUserId, submittedAt: now } : {}),
        ...(params.nextStatus === "APPROVED" ? { approvedByUserId: params.actorUserId, approvedAt: now } : {}),
        ...(params.nextStatus === "PUBLISHED" ? { publishedByUserId: params.actorUserId, publishedAt: now } : {}),
        ...(params.nextStatus === "REJECTED" ? { rejectionReason: params.reason ?? "Rejected by reviewer" } : {}),
        updatedAt: now,
      })
      .where(eq(budgets.id, budget.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: `budget.${params.nextStatus.toLowerCase()}`,
        targetType: "budget",
        targetId: updated.id,
        metadata: { budgetCode: updated.budgetCode, versionNumber: updated.versionNumber, reason: params.reason },
      },
      tx
    );

    return updated;
  });
}

/**
 * Clones a published/approved budget into a new Version N+1 DRAFT while preserving the original intact.
 */
export async function reviseBudget(params: {
  organizationId: string;
  companyId: string;
  sourceBudgetId: string;
  revisionReason: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(budgets)
      .where(and(eq(budgets.id, params.sourceBudgetId), eq(budgets.companyId, params.companyId)));
    if (!source) throw new NotFoundError("Source budget not found.");

    const newCode = await allocateNextBudgetCode(tx, params.companyId);
    const [revised] = await tx
      .insert(budgets)
      .values({
        companyId: params.companyId,
        budgetCode: newCode,
        name: `${source.name} (v${source.versionNumber + 1})`,
        description: source.description,
        fiscalYear: source.fiscalYear,
        startDate: source.startDate,
        endDate: source.endDate,
        budgetType: source.budgetType,
        scenario: "REVISED",
        versionNumber: source.versionNumber + 1,
        parentBudgetId: source.id,
        status: "DRAFT",
        currencyCode: source.currencyCode,
        totalBudgetAmount: source.totalBudgetAmount,
        revisionReason: params.revisionReason.trim(),
        createdByUserId: params.actorUserId,
      })
      .returning();

    const sourceLines = await tx.select().from(budgetLines).where(eq(budgetLines.budgetId, source.id));
    if (sourceLines.length > 0) {
      await tx.insert(budgetLines).values(
        sourceLines.map((l) => ({
          companyId: params.companyId,
          budgetId: revised.id,
          accountId: l.accountId,
          periodKey: l.periodKey,
          department: l.department,
          budgetAmount: l.budgetAmount,
          allocationMethod: l.allocationMethod,
          description: l.description,
          notes: l.notes,
        }))
      );
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "budget.revised",
        targetType: "budget",
        targetId: revised.id,
        metadata: { parentBudgetId: source.id, versionNumber: revised.versionNumber, reason: params.revisionReason },
      },
      tx
    );

    return revised;
  });
}

export async function importBudgetLinesCsv(params: {
  organizationId: string;
  companyId: string;
  budgetId: string;
  csvText: string;
  actorUserId: string;
}) {
  const parsed = parseBudgetCsv(params.csvText);
  if (parsed.errors.length > 0) {
    throw new ValidationError(`CSV import rejected with ${parsed.errors.length} error(s): ${parsed.errors[0].message}`);
  }

  const coa = await getDb()
    .select({ id: accounts.id, code: accounts.code })
    .from(accounts)
    .where(eq(accounts.companyId, params.companyId));
  const idByCode = new Map(coa.map((a) => [a.code.toLowerCase(), a.id]));

  const mappedLines = parsed.rows.map((r) => {
    const accId = idByCode.get(r.accountCode.toLowerCase());
    if (!accId) throw new ValidationError(`Row ${r.rowNumber}: AccountCode '${r.accountCode}' not found in this company.`);
    return {
      accountId: accId,
      periodKey: r.periodKey,
      department: r.department,
      budgetAmount: r.amount,
      allocationMethod: "MANUAL",
      notes: r.notes,
    };
  });

  return upsertBudgetLines({
    organizationId: params.organizationId,
    companyId: params.companyId,
    budgetId: params.budgetId,
    actorUserId: params.actorUserId,
    lines: mappedLines,
  });
}

export async function compareBudgets(params: {
  companyId: string;
  baseBudgetId: string;
  compareBudgetId: string;
}) {
  const [base, compare] = await Promise.all([
    getBudgetDetail({ companyId: params.companyId, budgetId: params.baseBudgetId }),
    getBudgetDetail({ companyId: params.companyId, budgetId: params.compareBudgetId }),
  ]);

  const byAcc = new Map<
    string,
    { accountCode: string; accountName: string; baseTotal: ReturnType<typeof toDecimal>; compareTotal: ReturnType<typeof toDecimal> }
  >();

  for (const l of base.lines) {
    const cur = byAcc.get(l.accountId) ?? {
      accountCode: l.accountCode,
      accountName: l.accountName,
      baseTotal: toDecimal(0),
      compareTotal: toDecimal(0),
    };
    cur.baseTotal = cur.baseTotal.plus(toDecimal(l.budgetAmount));
    byAcc.set(l.accountId, cur);
  }
  for (const l of compare.lines) {
    const cur = byAcc.get(l.accountId) ?? {
      accountCode: l.accountCode,
      accountName: l.accountName,
      baseTotal: toDecimal(0),
      compareTotal: toDecimal(0),
    };
    cur.compareTotal = cur.compareTotal.plus(toDecimal(l.budgetAmount));
    byAcc.set(l.accountId, cur);
  }

  return {
    baseBudget: { id: base.id, code: base.budgetCode, name: base.name, versionNumber: base.versionNumber, scenario: base.scenario },
    compareBudget: { id: compare.id, code: compare.budgetCode, name: compare.name, versionNumber: compare.versionNumber, scenario: compare.scenario },
    rows: Array.from(byAcc.values())
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
      .map((r) => ({
        accountCode: r.accountCode,
        accountName: r.accountName,
        baseTotal: toFixedMoney4(r.baseTotal),
        compareTotal: toFixedMoney4(r.compareTotal),
        difference: toFixedMoney4(r.compareTotal.minus(r.baseTotal)),
      })),
  };
}

/**
 * Authoritative Budget-versus-Actual report derived strictly from posted General Ledger entries.
 */
export async function getBudgetVsActualReport(params: {
  companyId: string;
  budgetId: string;
  periodKey?: string; // Optional YYYY-MM filter; omit for full budget range
}) {
  const db = getDb();
  const [detail, settings] = await Promise.all([
    getBudgetDetail({ companyId: params.companyId, budgetId: params.budgetId }),
    getOrInitBudgetSettings(params.companyId),
  ]);

  let dateFrom = detail.startDate;
  let dateTo = detail.endDate;
  if (params.periodKey && /^\d{4}-\d{2}$/.test(params.periodKey)) {
    const [y, m] = params.periodKey.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    dateFrom = `${params.periodKey}-01`;
    dateTo = `${params.periodKey}-${String(lastDay).padStart(2, "0")}`;
  }

  const relevantBudgetLines = params.periodKey
    ? detail.lines.filter((l) => l.periodKey === params.periodKey)
    : detail.lines;

  const postedLines = await db
    .select({
      accountId: journalLines.accountId,
      accountCode: accounts.code,
      accountName: accounts.name,
      accountCategory: accounts.category,
      normalBalance: accounts.normalBalance,
      debitAmount: journalLines.debitAmount,
      creditAmount: journalLines.creditAmount,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .innerJoin(accounts, eq(journalLines.accountId, accounts.id))
    .where(
      and(
        eq(journalEntries.companyId, params.companyId),
        inArray(journalEntries.status, ["POSTED", "REVERSED"]),
        gte(journalEntries.transactionDate, dateFrom),
        lte(journalEntries.transactionDate, dateTo)
      )
    );

  const accMap = new Map<
    string,
    {
      accountId: string;
      accountCode: string;
      accountName: string;
      accountCategory: string;
      budget: ReturnType<typeof toDecimal>;
      actual: ReturnType<typeof toDecimal>;
    }
  >();

  for (const bl of relevantBudgetLines) {
    const cur = accMap.get(bl.accountId) ?? {
      accountId: bl.accountId,
      accountCode: bl.accountCode,
      accountName: bl.accountName,
      accountCategory: bl.accountCategory,
      budget: toDecimal(0),
      actual: toDecimal(0),
    };
    cur.budget = cur.budget.plus(toDecimal(bl.budgetAmount));
    accMap.set(bl.accountId, cur);
  }

  for (const pl of postedLines) {
    if (!accMap.has(pl.accountId)) continue;
    const cur = accMap.get(pl.accountId)!;
    const net =
      pl.normalBalance === "CREDIT"
        ? toDecimal(pl.creditAmount).minus(toDecimal(pl.debitAmount))
        : toDecimal(pl.debitAmount).minus(toDecimal(pl.creditAmount));
    cur.actual = cur.actual.plus(net);
  }

  let totalBudget = toDecimal(0);
  let totalActual = toDecimal(0);
  let overBudgetCount = 0;
  let approachingCount = 0;

  const rows = Array.from(accMap.values())
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode))
    .map((item) => {
      totalBudget = totalBudget.plus(item.budget);
      totalActual = totalActual.plus(item.actual);
      const evalRes = evaluateBudgetVariance({
        accountCategory: item.accountCategory,
        budgetAmount: toFixedMoney4(item.budget),
        actualAmount: toFixedMoney4(item.actual),
        warningThresholdPercent: settings.warningThresholdPercent,
        criticalThresholdPercent: settings.criticalThresholdPercent,
      });
      if (evalRes.thresholdStatus === "OVER_BUDGET") overBudgetCount++;
      if (evalRes.thresholdStatus === "APPROACHING" || evalRes.thresholdStatus === "CRITICAL") approachingCount++;

      return {
        accountId: item.accountId,
        accountCode: item.accountCode,
        accountName: item.accountName,
        accountCategory: item.accountCategory,
        ...evalRes,
      };
    });

  return {
    budget: {
      id: detail.id,
      budgetCode: detail.budgetCode,
      name: detail.name,
      fiscalYear: detail.fiscalYear,
      scenario: detail.scenario,
      versionNumber: detail.versionNumber,
      status: detail.status,
      currencyCode: detail.currencyCode,
      dateFrom,
      dateTo,
    },
    summary: {
      totalBudget: toFixedMoney4(totalBudget),
      totalActual: toFixedMoney4(totalActual),
      totalRemaining: toFixedMoney4(totalBudget.minus(totalActual)),
      overallUtilizationPercent: totalBudget.gt(0) ? totalActual.div(totalBudget).mul(100).toFixed(2) : null,
      overBudgetCount,
      approachingCount,
    },
    rows,
  };
}
