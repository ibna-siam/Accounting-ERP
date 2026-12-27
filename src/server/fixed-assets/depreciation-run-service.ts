import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  assetCategories,
  depreciationRunItems,
  depreciationRuns,
  fixedAssets,
  type DepreciationMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  buildDepreciationJournalLines,
  calculatePeriodDepreciation,
  daysInCalendarMonth,
} from "./depreciation-engine";

export async function listDepreciationRuns(companyId: string) {
  return getDb()
    .select()
    .from(depreciationRuns)
    .where(eq(depreciationRuns.companyId, companyId))
    .orderBy(desc(depreciationRuns.periodKey), desc(depreciationRuns.createdAt));
}

export async function previewDepreciationRun(params: {
  companyId: string;
  periodYear: number;
  periodMonth: number;
}) {
  const periodKey = `${params.periodYear}-${String(params.periodMonth).padStart(2, "0")}`;
  const db = getDb();

  const [activeAssets, categories, alreadyPosted] = await Promise.all([
    db
      .select()
      .from(fixedAssets)
      .where(and(eq(fixedAssets.companyId, params.companyId), eq(fixedAssets.status, "ACTIVE"))),
    db.select().from(assetCategories).where(eq(assetCategories.companyId, params.companyId)),
    db
      .select({ assetId: depreciationRunItems.assetId })
      .from(depreciationRunItems)
      .where(
        and(
          eq(depreciationRunItems.companyId, params.companyId),
          eq(depreciationRunItems.periodKey, periodKey),
          eq(depreciationRunItems.status, "POSTED")
        )
      ),
  ]);

  const catById = new Map(categories.map((c) => [c.id, c]));
  const postedSet = new Set(alreadyPosted.map((p) => p.assetId));

  let totalDepreciation = toDecimal(0);
  const items: Array<{
    assetId: string;
    assetCode: string;
    assetName: string;
    depreciationExpenseAccountId: string;
    accumulatedDepreciationAccountId: string;
    openingCarryingAmount: string;
    depreciationAmount: string;
    closingAccumulatedDepreciation: string;
    closingCarryingAmount: string;
    isFullyDepreciated: boolean;
  }> = [];

  for (const asset of activeAssets) {
    if (postedSet.has(asset.id)) continue;
    const cat = catById.get(asset.categoryId);
    if (!cat) continue;

    const calc = calculatePeriodDepreciation({
      capitalizedCost: asset.capitalizedCost,
      residualValue: asset.residualValue,
      accumulatedDepreciation: asset.accumulatedDepreciation,
      usefulLifeMonths: asset.usefulLifeMonths,
      depreciationMethod: asset.depreciationMethod as DepreciationMethod,
      decliningRatePercent: asset.decliningRatePercent,
      prorationPolicy: (asset.prorationPolicy as "FULL_MONTH" | "EXACT_DAYS") ?? "FULL_MONTH",
      depreciationStartDate: asset.depreciationStartDate,
      periodYear: params.periodYear,
      periodMonth: params.periodMonth,
    });

    if (toDecimal(calc.depreciationExpense).lte(0)) continue;

    totalDepreciation = totalDepreciation.plus(toDecimal(calc.depreciationExpense));
    items.push({
      assetId: asset.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      depreciationExpenseAccountId: cat.depreciationExpenseAccountId,
      accumulatedDepreciationAccountId: cat.accumulatedDepreciationAccountId,
      openingCarryingAmount: calc.openingCarryingAmount,
      depreciationAmount: calc.depreciationExpense,
      closingAccumulatedDepreciation: calc.closingAccumulatedDepreciation,
      closingCarryingAmount: calc.closingCarryingAmount,
      isFullyDepreciated: calc.isFullyDepreciated,
    });
  }

  return {
    periodKey,
    assetCount: items.length,
    totalDepreciation: toFixedMoney4(totalDepreciation),
    items,
  };
}

export async function postDepreciationRun(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  periodYear: number;
  periodMonth: number;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(depreciationRuns)
    .where(and(eq(depreciationRuns.companyId, params.companyId), eq(depreciationRuns.idempotencyKey, params.idempotencyKey)));
  if (existingIdem) return existingIdem;

  const preview = await previewDepreciationRun({
    companyId: params.companyId,
    periodYear: params.periodYear,
    periodMonth: params.periodMonth,
  });

  if (preview.items.length === 0) {
    throw new ValidationError(`No eligible undepreciated active assets found for period ${preview.periodKey}.`);
  }

  const lastDay = daysInCalendarMonth(params.periodYear, params.periodMonth);
  const periodStartDate = `${preview.periodKey}-01`;
  const periodEndDate = `${preview.periodKey}-${String(lastDay).padStart(2, "0")}`;

  const journalLinesInput = buildDepreciationJournalLines({
    periodKey: preview.periodKey,
    items: preview.items,
  });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `gl-${params.idempotencyKey}`,
    directInput: {
      transactionDate: periodEndDate,
      referenceNumber: `DEPR-${preview.periodKey}`,
      description: `Monthly Fixed Asset Depreciation Run — ${preview.periodKey} (${preview.assetCount} asset(s))`,
      sourceType: "SYSTEM",
      currencyCode: "USD",
      lines: journalLinesInput,
    },
  });

  return withTransaction(async (tx) => {
    const [run] = await tx
      .insert(depreciationRuns)
      .values({
        companyId: params.companyId,
        periodKey: preview.periodKey,
        periodStartDate,
        periodEndDate,
        runDate: new Date().toISOString().slice(0, 10),
        assetCount: preview.assetCount,
        totalDepreciation: preview.totalDepreciation,
        status: "POSTED",
        journalEntryId: postedJournal.id,
        idempotencyKey: params.idempotencyKey,
        createdByUserId: params.actorUserId,
        postedByUserId: params.actorUserId,
        postedAt: new Date(),
      })
      .returning();

    await tx.insert(depreciationRunItems).values(
      preview.items.map((item) => ({
        companyId: params.companyId,
        runId: run.id,
        assetId: item.assetId,
        periodKey: preview.periodKey,
        openingCarryingAmount: item.openingCarryingAmount,
        depreciationAmount: item.depreciationAmount,
        closingAccumulatedDepreciation: item.closingAccumulatedDepreciation,
        closingCarryingAmount: item.closingCarryingAmount,
        status: "POSTED",
      }))
    );

    for (const item of preview.items) {
      await tx
        .update(fixedAssets)
        .set({
          accumulatedDepreciation: item.closingAccumulatedDepreciation,
          netBookValue: item.closingCarryingAmount,
          status: item.isFullyDepreciated ? "FULLY_DEPRECIATED" : "ACTIVE",
          updatedAt: new Date(),
        })
        .where(eq(fixedAssets.id, item.assetId));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "depreciation_run.posted",
        targetType: "depreciation_run",
        targetId: run.id,
        metadata: {
          periodKey: run.periodKey,
          assetCount: run.assetCount,
          totalDepreciation: run.totalDepreciation,
          journalEntryId: postedJournal.id,
        },
      },
      tx
    );

    return run;
  });
}

export async function reverseDepreciationRun(params: {
  organizationId: string;
  companyId: string;
  runId: string;
  actorUserId: string;
  reason: string;
  reversalDate: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [run] = await db
    .select()
    .from(depreciationRuns)
    .where(and(eq(depreciationRuns.id, params.runId), eq(depreciationRuns.companyId, params.companyId)));
  if (!run) throw new NotFoundError("Depreciation run not found.");
  if (run.status === "REVERSED") throw new ConflictError("Depreciation run is already reversed.");
  if (!run.journalEntryId) throw new ValidationError("Depreciation run has no linked journal entry.");

  const reversal = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: run.journalEntryId,
    reversalDate: params.reversalDate,
    reversalReason: params.reason,
    idempotencyKey: params.idempotencyKey,
  });

  return withTransaction(async (tx) => {
    const items = await tx
      .select()
      .from(depreciationRunItems)
      .where(and(eq(depreciationRunItems.runId, run.id), eq(depreciationRunItems.status, "POSTED")));

    for (const item of items) {
      const [asset] = await tx.select().from(fixedAssets).where(eq(fixedAssets.id, item.assetId)).for("update");
      const restoredAcc = toDecimal(asset.accumulatedDepreciation).minus(toDecimal(item.depreciationAmount));
      const restoredNbv = toDecimal(asset.capitalizedCost).minus(restoredAcc);
      await tx
        .update(fixedAssets)
        .set({
          accumulatedDepreciation: toFixedMoney4(restoredAcc),
          netBookValue: toFixedMoney4(restoredNbv),
          status: asset.status === "FULLY_DEPRECIATED" ? "ACTIVE" : asset.status,
          updatedAt: new Date(),
        })
        .where(eq(fixedAssets.id, asset.id));
    }

    await tx
      .update(depreciationRunItems)
      .set({ status: "REVERSED" })
      .where(eq(depreciationRunItems.runId, run.id));

    const [updated] = await tx
      .update(depreciationRuns)
      .set({ status: "REVERSED", reversalJournalEntryId: reversal.id })
      .where(eq(depreciationRuns.id, run.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "depreciation_run.reversed",
        targetType: "depreciation_run",
        targetId: updated.id,
        metadata: { periodKey: updated.periodKey, reversalJournalEntryId: reversal.id, reason: params.reason },
      },
      tx
    );

    return updated;
  });
}
