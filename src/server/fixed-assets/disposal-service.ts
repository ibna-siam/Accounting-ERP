import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  assetCategories,
  fixedAssets,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { buildDisposalJournalLines } from "./depreciation-engine";

export async function disposeFixedAsset(params: {
  organizationId: string;
  companyId: string;
  assetId: string;
  actorUserId: string;
  disposalDate: string;
  disposalType: "SALE" | "WRITE_OFF" | "SCRAP";
  disposalReason: string;
  proceeds: string | number;
  proceedsAccountId?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [asset] = await db
    .select()
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)));
  if (!asset) throw new NotFoundError("Fixed asset not found.");
  if (asset.status === "DISPOSED" || asset.status === "WRITTEN_OFF") {
    throw new ConflictError("Fixed asset has already been disposed or written off.");
  }
  if (asset.status === "DRAFT") {
    throw new ValidationError("Draft assets cannot be disposed before capitalization.");
  }
  if (asset.capitalizationDate && params.disposalDate < asset.capitalizationDate) {
    throw new ValidationError("Disposal date cannot precede capitalization date.");
  }

  const [cat] = await db.select().from(assetCategories).where(eq(assetCategories.id, asset.categoryId));

  if (toDecimal(params.proceeds).gt(0) && params.proceedsAccountId) {
    const [pAcc] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.proceedsAccountId), eq(accounts.companyId, params.companyId)));
    if (!pAcc || !pAcc.isPostable || pAcc.category !== "ASSET") {
      throw new ValidationError("Proceeds account must be an active, postable ASSET account in this company.");
    }
  }

  const calc = buildDisposalJournalLines({
    assetCode: asset.assetCode,
    assetName: asset.name,
    capitalizedCost: asset.capitalizedCost,
    accumulatedDepreciation: asset.accumulatedDepreciation,
    proceeds: params.proceeds,
    assetAccountId: cat.assetAccountId,
    accumulatedDepreciationAccountId: cat.accumulatedDepreciationAccountId,
    proceedsAccountId: params.proceedsAccountId,
    disposalGainAccountId: cat.disposalGainAccountId,
    disposalLossAccountId: cat.disposalLossAccountId,
  });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: params.idempotencyKey,
    directInput: {
      transactionDate: params.disposalDate,
      referenceNumber: asset.assetCode,
      description: `Fixed Asset ${params.disposalType}: ${asset.assetCode} — ${asset.name} (${params.disposalReason})`,
      sourceType: "SYSTEM",
      sourceId: asset.id,
      currencyCode: asset.currencyCode,
      lines: calc.lines,
    },
  });

  const [disposed] = await db
    .update(fixedAssets)
    .set({
      status: params.disposalType === "WRITE_OFF" ? "WRITTEN_OFF" : "DISPOSED",
      disposalDate: params.disposalDate,
      disposalType: params.disposalType,
      disposalReason: params.disposalReason.trim(),
      disposalProceeds: toFixedMoney4(toDecimal(params.proceeds)),
      disposalGainLoss: calc.gainOrLoss,
      disposalJournalEntryId: postedJournal.id,
      netBookValue: "0.0000",
      updatedAt: new Date(),
    })
    .where(eq(fixedAssets.id, asset.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "fixed_asset.disposed",
    targetType: "fixed_asset",
    targetId: disposed.id,
    metadata: {
      assetCode: disposed.assetCode,
      disposalType: params.disposalType,
      proceeds: disposed.disposalProceeds,
      gainOrLoss: disposed.disposalGainLoss,
      journalEntryId: postedJournal.id,
    },
  });

  return disposed;
}

export async function reverseAssetDisposal(params: {
  organizationId: string;
  companyId: string;
  assetId: string;
  actorUserId: string;
  reason: string;
  reversalDate: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [asset] = await db
    .select()
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)));
  if (!asset) throw new NotFoundError("Fixed asset not found.");
  if (!asset.disposalJournalEntryId || (asset.status !== "DISPOSED" && asset.status !== "WRITTEN_OFF")) {
    throw new ConflictError("Only disposed or written-off assets can have their disposal reversed.");
  }

  const reversal = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: asset.disposalJournalEntryId,
    reversalDate: params.reversalDate,
    reversalReason: params.reason,
    idempotencyKey: params.idempotencyKey,
  });

  const restoredNbv = toDecimal(asset.capitalizedCost).minus(toDecimal(asset.accumulatedDepreciation));
  const [restored] = await db
    .update(fixedAssets)
    .set({
      status: restoredNbv.lte(toDecimal(asset.residualValue)) ? "FULLY_DEPRECIATED" : "ACTIVE",
      netBookValue: toFixedMoney4(restoredNbv),
      disposalDate: null,
      disposalType: null,
      disposalReason: null,
      disposalProceeds: null,
      disposalGainLoss: null,
      disposalJournalEntryId: null,
      updatedAt: new Date(),
    })
    .where(eq(fixedAssets.id, asset.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "fixed_asset.disposal_reversed",
    targetType: "fixed_asset",
    targetId: restored.id,
    metadata: { reversalJournalEntryId: reversal.id, reason: params.reason },
  });

  return restored;
}

/**
 * Compares the Fixed Asset Register (active & fully depreciated assets) against
 * live General Ledger balances on each category's Asset and Accumulated Depreciation accounts.
 */
export async function getFixedAssetReconciliation(companyId: string) {
  const db = getDb();
  const [categories, assets] = await Promise.all([
    db.select().from(assetCategories).where(eq(assetCategories.companyId, companyId)),
    db
      .select()
      .from(fixedAssets)
      .where(and(eq(fixedAssets.companyId, companyId), inArray(fixedAssets.status, ["ACTIVE", "FULLY_DEPRECIATED"]))),
  ]);

  let regCost = toDecimal(0);
  let regAccDepr = toDecimal(0);
  for (const a of assets) {
    regCost = regCost.plus(toDecimal(a.capitalizedCost));
    regAccDepr = regAccDepr.plus(toDecimal(a.accumulatedDepreciation));
  }
  const regNbv = regCost.minus(regAccDepr);

  const assetAccIds = Array.from(new Set(categories.map((c) => c.assetAccountId)));
  const deprAccIds = Array.from(new Set(categories.map((c) => c.accumulatedDepreciationAccountId)));

  const sumGl = async (accIds: string[], invertCredit: boolean) => {
    if (accIds.length === 0) return toDecimal(0);
    const rows = await db
      .select({ debit: journalLines.debitAmount, credit: journalLines.creditAmount })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalLines.companyId, companyId),
          inArray(journalLines.accountId, accIds),
          inArray(journalEntries.status, ["POSTED", "REVERSED"])
        )
      );
    let total = toDecimal(0);
    for (const r of rows) {
      total = invertCredit
        ? total.plus(toDecimal(r.credit)).minus(toDecimal(r.debit))
        : total.plus(toDecimal(r.debit)).minus(toDecimal(r.credit));
    }
    return total;
  };

  const [glCost, glAccDepr] = await Promise.all([sumGl(assetAccIds, false), sumGl(deprAccIds, true)]);
  const glNbv = glCost.minus(glAccDepr);

  const costVariance = regCost.minus(glCost).toDecimalPlaces(4);
  const accDeprVariance = regAccDepr.minus(glAccDepr).toDecimalPlaces(4);

  return {
    activeAssetCount: assets.length,
    register: {
      totalCost: toFixedMoney4(regCost),
      totalAccumulatedDepreciation: toFixedMoney4(regAccDepr),
      netBookValue: toFixedMoney4(regNbv),
    },
    generalLedger: {
      totalCost: toFixedMoney4(glCost),
      totalAccumulatedDepreciation: toFixedMoney4(glAccDepr),
      netBookValue: toFixedMoney4(glNbv),
    },
    variance: {
      costVariance: toFixedMoney4(costVariance),
      accumulatedDepreciationVariance: toFixedMoney4(accDeprVariance),
      netBookValueVariance: toFixedMoney4(regNbv.minus(glNbv)),
      isReconciled: costVariance.isZero() && accDeprVariance.isZero(),
    },
  };
}
