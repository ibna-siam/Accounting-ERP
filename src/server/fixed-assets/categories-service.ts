import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  assetCategories,
  fixedAssets,
  fixedAssetSettings,
  type DepreciationMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";

const BLOCKED_CONTROL_CODES = new Set(["AR_CONTROL", "AP_CONTROL"]);

export async function getOrInitFixedAssetSettings(companyId: string, tx?: DbTransaction) {
  const executor = tx ?? getDb();
  const [existing] = await executor
    .select()
    .from(fixedAssetSettings)
    .where(eq(fixedAssetSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await executor
    .insert(fixedAssetSettings)
    .values({ companyId })
    .returning();
  return created;
}

/**
 * Atomic, row-locked sequential asset code allocation (FA-0001, FA-0002...).
 * Zero MAX(number)+1 race conditions.
 */
export async function allocateNextAssetCode(tx: DbTransaction, companyId: string): Promise<string> {
  await getOrInitFixedAssetSettings(companyId, tx);
  const [row] = await tx
    .update(fixedAssetSettings)
    .set({
      nextAssetNumber: sql`${fixedAssetSettings.nextAssetNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(fixedAssetSettings.companyId, companyId))
    .returning({
      prefix: fixedAssetSettings.assetPrefix,
      allocated: sql<number>`${fixedAssetSettings.nextAssetNumber} - 1`,
    });
  return `${row.prefix}${String(row.allocated).padStart(4, "0")}`;
}

export async function listAssetCategories(companyId: string) {
  return getDb()
    .select()
    .from(assetCategories)
    .where(eq(assetCategories.companyId, companyId))
    .orderBy(asc(assetCategories.code));
}

export async function createAssetCategory(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  description?: string | null;
  assetAccountId: string;
  accumulatedDepreciationAccountId: string;
  depreciationExpenseAccountId: string;
  disposalGainAccountId: string;
  disposalLossAccountId: string;
  defaultDepreciationMethod?: DepreciationMethod;
  defaultUsefulLifeMonths?: number;
  defaultDecliningRatePercent?: string | null;
  defaultResidualPercent?: string;
  capitalizationThreshold?: string;
}) {
  return withTransaction(async (tx) => {
    const accIds = Array.from(
      new Set([
        params.assetAccountId,
        params.accumulatedDepreciationAccountId,
        params.depreciationExpenseAccountId,
        params.disposalGainAccountId,
        params.disposalLossAccountId,
      ])
    );

    const coaRows = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, accIds)));

    const byId = new Map(coaRows.map((a) => [a.id, a]));
    if (byId.size !== accIds.length) {
      throw new ValidationError("One or more category COA accounts do not belong to this company.");
    }

    for (const acc of coaRows) {
      if (acc.systemCode && BLOCKED_CONTROL_CODES.has(acc.systemCode)) {
        throw new ValidationError(`AR/AP control account '${acc.code}' cannot be used in Fixed Asset categories.`);
      }
      if (!acc.isPostable || acc.status !== "ACTIVE") {
        throw new ValidationError(`Account '${acc.code}' must be active and postable.`);
      }
    }

    if (byId.get(params.assetAccountId)!.category !== "ASSET") {
      throw new ValidationError("Asset account must have ASSET classification.");
    }
    if (byId.get(params.accumulatedDepreciationAccountId)!.category !== "ASSET") {
      throw new ValidationError("Accumulated depreciation account must have ASSET (contra-asset) classification.");
    }
    if (byId.get(params.depreciationExpenseAccountId)!.category !== "EXPENSE") {
      throw new ValidationError("Depreciation expense account must have EXPENSE classification.");
    }
    if (byId.get(params.disposalGainAccountId)!.category !== "INCOME") {
      throw new ValidationError("Disposal gain account must have INCOME classification.");
    }
    if (byId.get(params.disposalLossAccountId)!.category !== "EXPENSE") {
      throw new ValidationError("Disposal loss account must have EXPENSE classification.");
    }

    const [dup] = await tx
      .select({ id: assetCategories.id })
      .from(assetCategories)
      .where(and(eq(assetCategories.companyId, params.companyId), eq(assetCategories.code, params.code.trim())));
    if (dup) throw new ConflictError(`Asset category code '${params.code}' already exists.`);

    const [created] = await tx
      .insert(assetCategories)
      .values({
        companyId: params.companyId,
        code: params.code.trim(),
        name: params.name.trim(),
        description: params.description ?? null,
        assetAccountId: params.assetAccountId,
        accumulatedDepreciationAccountId: params.accumulatedDepreciationAccountId,
        depreciationExpenseAccountId: params.depreciationExpenseAccountId,
        disposalGainAccountId: params.disposalGainAccountId,
        disposalLossAccountId: params.disposalLossAccountId,
        defaultDepreciationMethod: params.defaultDepreciationMethod ?? "STRAIGHT_LINE",
        defaultUsefulLifeMonths: params.defaultUsefulLifeMonths ?? 60,
        defaultDecliningRatePercent: params.defaultDecliningRatePercent ?? null,
        defaultResidualPercent: toFixedMoney4(toDecimal(params.defaultResidualPercent ?? 0)),
        capitalizationThreshold: toFixedMoney4(toDecimal(params.capitalizationThreshold ?? 0)),
        status: "ACTIVE",
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "fixed_asset_category.created",
        targetType: "asset_category",
        targetId: created.id,
        metadata: { code: created.code, name: created.name },
      },
      tx
    );

    return created;
  });
}

export async function archiveAssetCategory(params: {
  organizationId: string;
  companyId: string;
  categoryId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [cat] = await tx
      .select()
      .from(assetCategories)
      .where(and(eq(assetCategories.id, params.categoryId), eq(assetCategories.companyId, params.companyId)));
    if (!cat) throw new NotFoundError("Asset category not found.");

    const activeDeps = await tx
      .select({ id: fixedAssets.id })
      .from(fixedAssets)
      .where(
        and(
          eq(fixedAssets.companyId, params.companyId),
          eq(fixedAssets.categoryId, cat.id),
          inArray(fixedAssets.status, ["DRAFT", "ACTIVE"])
        )
      )
      .limit(1);
    if (activeDeps.length > 0) {
      throw new ConflictError("Cannot deactivate an asset category while active or draft assets depend on it.");
    }

    const [updated] = await tx
      .update(assetCategories)
      .set({ status: "INACTIVE", updatedAt: new Date() })
      .where(eq(assetCategories.id, cat.id))
      .returning();

    return updated;
  });
}
