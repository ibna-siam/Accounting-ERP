import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  assetAdjustments,
  assetCategories,
  assetTransfers,
  depreciationRunItems,
  fixedAssets,
  supplierBillLines,
  supplierBills,
  type DepreciationMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { allocateNextAssetCode } from "./categories-service";
import {
  buildDirectAcquisitionJournalLines,
  generateDepreciationSchedule,
} from "./depreciation-engine";

export async function listFixedAssets(params: {
  companyId: string;
  status?: string;
  categoryId?: string;
}) {
  const rows = await getDb()
    .select()
    .from(fixedAssets)
    .where(eq(fixedAssets.companyId, params.companyId))
    .orderBy(desc(fixedAssets.acquisitionDate), desc(fixedAssets.createdAt));

  return rows.filter((r) => {
    if (params.status && r.status !== params.status) return false;
    if (params.categoryId && r.categoryId !== params.categoryId) return false;
    return true;
  });
}

export async function getFixedAssetDetail(params: { companyId: string; assetId: string }) {
  const db = getDb();
  const [asset] = await db
    .select()
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)));
  if (!asset) throw new NotFoundError("Fixed asset not found in this company.");

  const [category, postedItems, transfers, adjustments] = await Promise.all([
    db.select().from(assetCategories).where(eq(assetCategories.id, asset.categoryId)).then((r) => r[0]),
    db
      .select()
      .from(depreciationRunItems)
      .where(and(eq(depreciationRunItems.companyId, params.companyId), eq(depreciationRunItems.assetId, asset.id)))
      .orderBy(desc(depreciationRunItems.periodKey)),
    db
      .select()
      .from(assetTransfers)
      .where(and(eq(assetTransfers.companyId, params.companyId), eq(assetTransfers.assetId, asset.id)))
      .orderBy(desc(assetTransfers.effectiveDate)),
    db
      .select()
      .from(assetAdjustments)
      .where(and(eq(assetAdjustments.companyId, params.companyId), eq(assetAdjustments.assetId, asset.id)))
      .orderBy(desc(assetAdjustments.effectiveDate)),
  ]);

  const schedule = generateDepreciationSchedule({
    capitalizedCost: asset.capitalizedCost,
    residualValue: asset.residualValue,
    usefulLifeMonths: asset.usefulLifeMonths,
    depreciationMethod: asset.depreciationMethod as DepreciationMethod,
    decliningRatePercent: asset.decliningRatePercent,
    prorationPolicy: (asset.prorationPolicy as "FULL_MONTH" | "EXACT_DAYS") ?? "FULL_MONTH",
    depreciationStartDate: asset.depreciationStartDate,
  });

  return { ...asset, category, schedule, postedDepreciation: postedItems, transfers, adjustments };
}

export async function createFixedAssetDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  categoryId: string;
  name: string;
  description?: string | null;
  acquisitionDate: string;
  depreciationStartDate?: string;
  currencyCode?: string;
  acquisitionCost: string | number;
  residualValue?: string | number;
  usefulLifeMonths?: number;
  depreciationMethod?: DepreciationMethod;
  decliningRatePercent?: string | null;
  prorationPolicy?: "FULL_MONTH" | "EXACT_DAYS";
  location?: string | null;
  department?: string | null;
  serialNumber?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  supplierId?: string | null;
  sourceBillId?: string | null;
  sourceBillLineId?: string | null;
  notes?: string | null;
}) {
  const cost = toDecimal(params.acquisitionCost);
  const residual = toDecimal(params.residualValue ?? 0);
  if (cost.lte(0)) throw new ValidationError("Acquisition cost must be greater than zero.");
  if (residual.isNegative() || residual.gt(cost)) {
    throw new ValidationError("Residual value must be between 0 and acquisition cost.");
  }

  return withTransaction(async (tx) => {
    const [cat] = await tx
      .select()
      .from(assetCategories)
      .where(and(eq(assetCategories.id, params.categoryId), eq(assetCategories.companyId, params.companyId)));
    if (!cat || cat.status !== "ACTIVE") {
      throw new ValidationError("Selected asset category is invalid or inactive.");
    }

    // Duplicate capitalization protection on supplier bill line
    if (params.sourceBillLineId) {
      const [dup] = await tx
        .select({ id: fixedAssets.id, assetCode: fixedAssets.assetCode })
        .from(fixedAssets)
        .where(
          and(
            eq(fixedAssets.companyId, params.companyId),
            eq(fixedAssets.sourceBillLineId, params.sourceBillLineId)
          )
        );
      if (dup) {
        throw new ConflictError(`Supplier bill line is already capitalized under asset '${dup.assetCode}'.`);
      }
    }

    const assetCode = await allocateNextAssetCode(tx, params.companyId);
    const costFixed = toFixedMoney4(cost);

    const [created] = await tx
      .insert(fixedAssets)
      .values({
        companyId: params.companyId,
        categoryId: cat.id,
        assetCode,
        name: params.name.trim(),
        description: params.description ?? null,
        acquisitionDate: params.acquisitionDate,
        depreciationStartDate: params.depreciationStartDate ?? params.acquisitionDate,
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        acquisitionCost: costFixed,
        capitalizedCost: costFixed,
        residualValue: toFixedMoney4(residual),
        accumulatedDepreciation: "0.0000",
        netBookValue: costFixed,
        usefulLifeMonths: params.usefulLifeMonths ?? cat.defaultUsefulLifeMonths,
        depreciationMethod: params.depreciationMethod ?? cat.defaultDepreciationMethod,
        decliningRatePercent: params.decliningRatePercent ?? cat.defaultDecliningRatePercent,
        prorationPolicy: params.prorationPolicy ?? "FULL_MONTH",
        location: params.location ?? null,
        department: params.department ?? null,
        serialNumber: params.serialNumber ?? null,
        manufacturer: params.manufacturer ?? null,
        model: params.model ?? null,
        supplierId: params.supplierId ?? null,
        sourceBillId: params.sourceBillId ?? null,
        sourceBillLineId: params.sourceBillLineId ?? null,
        status: "DRAFT",
        notes: params.notes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "fixed_asset.draft_created",
        targetType: "fixed_asset",
        targetId: created.id,
        metadata: { assetCode: created.assetCode, cost: created.capitalizedCost },
      },
      tx
    );

    return created;
  });
}

/**
 * Capitalizes a draft fixed asset:
 * - Path A (mode="FROM_SUPPLIER_BILL"): verifies the linked supplier bill is ISSUED/PAID and posted to the category's Asset account -> activates without duplicate GL entry!
 * - Path B (mode="DIRECT_ACQUISITION"): posts Dr Fixed Asset / Cr Cash-Bank or AP via AccountingPostingService!
 */
export async function capitalizeFixedAsset(params: {
  organizationId: string;
  companyId: string;
  assetId: string;
  actorUserId: string;
  capitalizationDate: string;
  mode: "FROM_SUPPLIER_BILL" | "DIRECT_ACQUISITION";
  creditAccountId?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [asset] = await db
    .select()
    .from(fixedAssets)
    .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)));
  if (!asset) throw new NotFoundError("Fixed asset not found.");
  if (asset.status === "ACTIVE" && asset.capitalizationDate) return asset;
  if (asset.status !== "DRAFT") {
    throw new ConflictError(`Only DRAFT assets can be capitalized (current status: ${asset.status}).`);
  }

  const [cat] = await db.select().from(assetCategories).where(eq(assetCategories.id, asset.categoryId));
  let journalEntryId: string | null = null;

  if (params.mode === "FROM_SUPPLIER_BILL") {
    if (!asset.sourceBillId || !asset.sourceBillLineId) {
      throw new ValidationError("Asset must reference a supplier bill and bill line to capitalize from a bill.");
    }
    const [bill] = await db
      .select()
      .from(supplierBills)
      .where(and(eq(supplierBills.id, asset.sourceBillId), eq(supplierBills.companyId, params.companyId)));
    if (!bill || !bill.journalEntryId || bill.status === "DRAFT" || bill.status === "VOID") {
      throw new ValidationError("Linked supplier bill must be posted (ISSUED/PARTIALLY_PAID/PAID) before capitalization.");
    }
    const [billLine] = await db
      .select()
      .from(supplierBillLines)
      .where(and(eq(supplierBillLines.id, asset.sourceBillLineId), eq(supplierBillLines.billId, bill.id)));
    if (!billLine || billLine.expenseAccountId !== cat.assetAccountId) {
      throw new ValidationError(
        "Supplier bill line must be posted to the category's Fixed Asset account to avoid duplicate GL postings."
      );
    }
    journalEntryId = bill.journalEntryId;
  } else {
    if (!params.creditAccountId) {
      throw new ValidationError("A funding credit account (Cash/Bank or AP) is required for direct acquisition.");
    }
    const [creditAcc] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.creditAccountId), eq(accounts.companyId, params.companyId)));
    if (!creditAcc || !creditAcc.isPostable || creditAcc.status !== "ACTIVE") {
      throw new ValidationError("Selected funding credit account must be active and postable in this company.");
    }

    const lines = buildDirectAcquisitionJournalLines({
      assetAccountId: cat.assetAccountId,
      creditAccountId: creditAcc.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      cost: asset.capitalizedCost,
    });

    const posted = await AccountingPostingService.postJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      idempotencyKey: params.idempotencyKey,
      directInput: {
        transactionDate: params.capitalizationDate,
        referenceNumber: asset.assetCode,
        description: `Fixed Asset Acquisition: ${asset.assetCode} — ${asset.name}`,
        sourceType: "SYSTEM",
        sourceId: asset.id,
        currencyCode: asset.currencyCode,
        lines,
      },
    });
    journalEntryId = posted.id;
  }

  const [activated] = await db
    .update(fixedAssets)
    .set({
      status: "ACTIVE",
      capitalizationDate: params.capitalizationDate,
      inServiceDate: params.capitalizationDate,
      acquisitionJournalEntryId: journalEntryId,
      updatedAt: new Date(),
    })
    .where(eq(fixedAssets.id, asset.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "fixed_asset.capitalized",
    targetType: "fixed_asset",
    targetId: activated.id,
    metadata: { assetCode: activated.assetCode, mode: params.mode, journalEntryId },
  });

  return activated;
}

/**
 * Operational location/department transfer. Does NOT create unnecessary GL postings.
 */
export async function transferFixedAsset(params: {
  organizationId: string;
  companyId: string;
  assetId: string;
  actorUserId: string;
  toLocation?: string | null;
  toDepartment?: string | null;
  effectiveDate: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const [asset] = await tx
      .select()
      .from(fixedAssets)
      .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)))
      .for("update");
    if (!asset) throw new NotFoundError("Fixed asset not found.");
    if (asset.status === "DISPOSED" || asset.status === "WRITTEN_OFF") {
      throw new ConflictError("Cannot transfer a disposed or written-off asset.");
    }

    const [transfer] = await tx
      .insert(assetTransfers)
      .values({
        companyId: params.companyId,
        assetId: asset.id,
        fromLocation: asset.location,
        toLocation: params.toLocation ?? asset.location,
        fromDepartment: asset.department,
        toDepartment: params.toDepartment ?? asset.department,
        effectiveDate: params.effectiveDate,
        reason: params.reason.trim(),
        transferredByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .update(fixedAssets)
      .set({
        location: params.toLocation ?? asset.location,
        department: params.toDepartment ?? asset.department,
        updatedAt: new Date(),
      })
      .where(eq(fixedAssets.id, asset.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "fixed_asset.transferred",
        targetType: "fixed_asset",
        targetId: asset.id,
        metadata: { fromLocation: asset.location, toLocation: params.toLocation, reason: params.reason },
      },
      tx
    );

    return transfer;
  });
}

/**
 * Prospective change in accounting estimate (useful life, residual value, method).
 * Never rewrites historical posted depreciation entries.
 */
export async function adjustAssetDepreciationConfig(params: {
  organizationId: string;
  companyId: string;
  assetId: string;
  actorUserId: string;
  effectiveDate: string;
  reason: string;
  usefulLifeMonths?: number;
  residualValue?: string | number;
  depreciationMethod?: DepreciationMethod;
}) {
  return withTransaction(async (tx) => {
    const [asset] = await tx
      .select()
      .from(fixedAssets)
      .where(and(eq(fixedAssets.id, params.assetId), eq(fixedAssets.companyId, params.companyId)))
      .for("update");
    if (!asset) throw new NotFoundError("Fixed asset not found.");
    if (asset.status !== "ACTIVE") {
      throw new ConflictError("Only ACTIVE fixed assets can undergo prospective depreciation adjustments.");
    }

    const newResidual = params.residualValue !== undefined ? toDecimal(params.residualValue) : toDecimal(asset.residualValue);
    if (newResidual.isNegative() || newResidual.gt(toDecimal(asset.netBookValue))) {
      throw new ValidationError("Revised residual value cannot be negative or exceed current Net Book Value.");
    }

    const prevConfig = {
      usefulLifeMonths: asset.usefulLifeMonths,
      residualValue: asset.residualValue,
      depreciationMethod: asset.depreciationMethod,
    };
    const nextConfig = {
      usefulLifeMonths: params.usefulLifeMonths ?? asset.usefulLifeMonths,
      residualValue: toFixedMoney4(newResidual),
      depreciationMethod: params.depreciationMethod ?? asset.depreciationMethod,
    };

    const [adj] = await tx
      .insert(assetAdjustments)
      .values({
        companyId: params.companyId,
        assetId: asset.id,
        effectiveDate: params.effectiveDate,
        reason: params.reason.trim(),
        previousConfig: prevConfig,
        newConfig: nextConfig,
        adjustedByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .update(fixedAssets)
      .set({
        usefulLifeMonths: nextConfig.usefulLifeMonths,
        residualValue: nextConfig.residualValue,
        depreciationMethod: nextConfig.depreciationMethod,
        updatedAt: new Date(),
      })
      .where(eq(fixedAssets.id, asset.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "fixed_asset.estimate_adjusted",
        targetType: "fixed_asset",
        targetId: asset.id,
        metadata: { reason: params.reason, prevConfig, nextConfig },
      },
      tx
    );

    return adj;
  });
}
