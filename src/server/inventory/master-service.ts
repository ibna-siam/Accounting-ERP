import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  inventoryCategories,
  inventoryItems,
  inventoryMovements,
  inventorySettings,
  inventoryStockBalances,
  inventoryUnits,
  inventoryWarehouses,
  type InventoryItemType,
  type InventoryValuationMethod,
} from "@/lib/db/schema";
import { toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";

async function validateCompanyAccount(params: {
  companyId: string;
  accountId: string | null | undefined;
  expectedCategory: "ASSET" | "EXPENSE" | "INCOME" | "EQUITY";
  label: string;
}) {
  if (!params.accountId) return null;
  const [acc] = await getDb()
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId)));

  if (!acc) {
    throw new ValidationError(`${params.label} account does not belong to this company.`);
  }
  if (acc.status !== "ACTIVE" || !acc.isPostable) {
    throw new ValidationError(`${params.label} account (${acc.code}) must be active and postable.`);
  }
  if (acc.category !== params.expectedCategory) {
    throw new ValidationError(
      `${params.label} account (${acc.code}) must have category ${params.expectedCategory}, found ${acc.category}.`
    );
  }
  return acc;
}

export async function getOrInitInventorySettings(companyId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(inventorySettings)
    .where(eq(inventorySettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await db
    .insert(inventorySettings)
    .values({ companyId })
    .onConflictDoNothing()
    .returning();

  if (created) return created;
  const [refetched] = await db
    .select()
    .from(inventorySettings)
    .where(eq(inventorySettings.companyId, companyId));
  return refetched;
}

export async function updateInventorySettings(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  inventoryEnabled?: boolean;
  defaultValuationMethod?: InventoryValuationMethod;
  defaultWarehouseId?: string | null;
  allowNegativeStock?: boolean;
  requireAdjustmentApproval?: boolean;
  defaultInventoryAssetAccountId?: string | null;
  defaultCogsAccountId?: string | null;
  defaultSalesAccountId?: string | null;
  defaultAdjustmentAccountId?: string | null;
  defaultOpeningEquityAccountId?: string | null;
  itemPrefix?: string;
  transferPrefix?: string;
  countPrefix?: string;
  adjustmentPrefix?: string;
}) {
  await getOrInitInventorySettings(params.companyId);

  if (params.defaultWarehouseId) {
    const [wh] = await getDb()
      .select()
      .from(inventoryWarehouses)
      .where(
        and(
          eq(inventoryWarehouses.id, params.defaultWarehouseId),
          eq(inventoryWarehouses.companyId, params.companyId)
        )
      );
    if (!wh) throw new ValidationError("Default warehouse does not belong to this company.");
  }

  await Promise.all([
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultInventoryAssetAccountId,
      expectedCategory: "ASSET",
      label: "Default Inventory Asset",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultCogsAccountId,
      expectedCategory: "EXPENSE",
      label: "Default COGS",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultSalesAccountId,
      expectedCategory: "INCOME",
      label: "Default Sales Revenue",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultAdjustmentAccountId,
      expectedCategory: "EXPENSE",
      label: "Default Inventory Adjustment",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultOpeningEquityAccountId,
      expectedCategory: "EQUITY",
      label: "Default Opening Equity",
    }),
  ]);

  const [updated] = await getDb()
    .update(inventorySettings)
    .set({
      ...(params.inventoryEnabled !== undefined ? { inventoryEnabled: params.inventoryEnabled } : {}),
      ...(params.defaultValuationMethod ? { defaultValuationMethod: params.defaultValuationMethod } : {}),
      ...(params.defaultWarehouseId !== undefined ? { defaultWarehouseId: params.defaultWarehouseId } : {}),
      ...(params.allowNegativeStock !== undefined ? { allowNegativeStock: params.allowNegativeStock } : {}),
      ...(params.requireAdjustmentApproval !== undefined
        ? { requireAdjustmentApproval: params.requireAdjustmentApproval }
        : {}),
      ...(params.defaultInventoryAssetAccountId !== undefined
        ? { defaultInventoryAssetAccountId: params.defaultInventoryAssetAccountId }
        : {}),
      ...(params.defaultCogsAccountId !== undefined
        ? { defaultCogsAccountId: params.defaultCogsAccountId }
        : {}),
      ...(params.defaultSalesAccountId !== undefined
        ? { defaultSalesAccountId: params.defaultSalesAccountId }
        : {}),
      ...(params.defaultAdjustmentAccountId !== undefined
        ? { defaultAdjustmentAccountId: params.defaultAdjustmentAccountId }
        : {}),
      ...(params.defaultOpeningEquityAccountId !== undefined
        ? { defaultOpeningEquityAccountId: params.defaultOpeningEquityAccountId }
        : {}),
      ...(params.itemPrefix ? { itemPrefix: params.itemPrefix.trim() } : {}),
      ...(params.transferPrefix ? { transferPrefix: params.transferPrefix.trim() } : {}),
      ...(params.countPrefix ? { countPrefix: params.countPrefix.trim() } : {}),
      ...(params.adjustmentPrefix ? { adjustmentPrefix: params.adjustmentPrefix.trim() } : {}),
      updatedByUserId: params.actorUserId,
      updatedAt: new Date(),
    })
    .where(eq(inventorySettings.companyId, params.companyId))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.settings_updated",
    targetType: "inventory_settings",
    targetId: updated.id,
  });

  return updated;
}

export async function listUnits(companyId: string) {
  return getDb()
    .select()
    .from(inventoryUnits)
    .where(eq(inventoryUnits.companyId, companyId))
    .orderBy(asc(inventoryUnits.code));
}

export async function createUnit(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  symbol: string;
  decimalPrecision?: number;
  baseUnitId?: string | null;
  conversionFactor?: string | number;
}) {
  const code = params.code.trim().toUpperCase();
  if (!code) throw new ValidationError("Unit code is required.");

  if (params.baseUnitId) {
    const [base] = await getDb()
      .select()
      .from(inventoryUnits)
      .where(and(eq(inventoryUnits.id, params.baseUnitId), eq(inventoryUnits.companyId, params.companyId)));
    if (!base) throw new ValidationError("Base unit does not belong to this company.");
  }

  const [existing] = await getDb()
    .select()
    .from(inventoryUnits)
    .where(and(eq(inventoryUnits.companyId, params.companyId), eq(inventoryUnits.code, code)));
  if (existing) throw new ConflictError(`Unit code ${code} already exists.`);

  const [created] = await getDb()
    .insert(inventoryUnits)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      symbol: params.symbol.trim(),
      decimalPrecision: params.decimalPrecision ?? 2,
      baseUnitId: params.baseUnitId ?? null,
      conversionFactor: Number(params.conversionFactor ?? 1).toFixed(6),
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.unit_created",
    targetType: "inventory_unit",
    targetId: created.id,
    metadata: { code: created.code },
  });

  return created;
}

export async function listCategories(companyId: string) {
  return getDb()
    .select()
    .from(inventoryCategories)
    .where(eq(inventoryCategories.companyId, companyId))
    .orderBy(asc(inventoryCategories.code));
}

export async function createCategory(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  description?: string | null;
  parentCategoryId?: string | null;
  defaultInventoryAccountId?: string | null;
  defaultCogsAccountId?: string | null;
  defaultSalesAccountId?: string | null;
  defaultPurchaseAccountId?: string | null;
}) {
  const code = params.code.trim().toUpperCase();
  if (!code) throw new ValidationError("Category code is required.");

  if (params.parentCategoryId) {
    const [parent] = await getDb()
      .select()
      .from(inventoryCategories)
      .where(
        and(
          eq(inventoryCategories.id, params.parentCategoryId),
          eq(inventoryCategories.companyId, params.companyId)
        )
      );
    if (!parent) throw new ValidationError("Parent category does not belong to this company.");
  }

  await Promise.all([
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultInventoryAccountId,
      expectedCategory: "ASSET",
      label: "Category Inventory Asset",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultCogsAccountId,
      expectedCategory: "EXPENSE",
      label: "Category COGS",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultSalesAccountId,
      expectedCategory: "INCOME",
      label: "Category Sales Revenue",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.defaultPurchaseAccountId,
      expectedCategory: "EXPENSE",
      label: "Category Purchase Expense",
    }),
  ]);

  const [existing] = await getDb()
    .select()
    .from(inventoryCategories)
    .where(and(eq(inventoryCategories.companyId, params.companyId), eq(inventoryCategories.code, code)));
  if (existing) throw new ConflictError(`Category code ${code} already exists.`);

  const [created] = await getDb()
    .insert(inventoryCategories)
    .values({
      companyId: params.companyId,
      code,
      name: params.name.trim(),
      description: params.description ?? null,
      parentCategoryId: params.parentCategoryId ?? null,
      defaultInventoryAccountId: params.defaultInventoryAccountId ?? null,
      defaultCogsAccountId: params.defaultCogsAccountId ?? null,
      defaultSalesAccountId: params.defaultSalesAccountId ?? null,
      defaultPurchaseAccountId: params.defaultPurchaseAccountId ?? null,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.category_created",
    targetType: "inventory_category",
    targetId: created.id,
    metadata: { code: created.code },
  });

  return created;
}

export async function listWarehouses(companyId: string) {
  return getDb()
    .select()
    .from(inventoryWarehouses)
    .where(eq(inventoryWarehouses.companyId, companyId))
    .orderBy(asc(inventoryWarehouses.code));
}

export async function createWarehouse(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  code: string;
  name: string;
  address?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  isDefault?: boolean;
}) {
  const code = params.code.trim().toUpperCase();
  if (!code) throw new ValidationError("Warehouse code is required.");

  const [existing] = await getDb()
    .select()
    .from(inventoryWarehouses)
    .where(and(eq(inventoryWarehouses.companyId, params.companyId), eq(inventoryWarehouses.code, code)));
  if (existing) throw new ConflictError(`Warehouse code ${code} already exists.`);

  return withTransaction(async (tx) => {
    if (params.isDefault) {
      await tx
        .update(inventoryWarehouses)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(inventoryWarehouses.companyId, params.companyId));
    }

    const [created] = await tx
      .insert(inventoryWarehouses)
      .values({
        companyId: params.companyId,
        code,
        name: params.name.trim(),
        address: params.address ?? null,
        contactName: params.contactName ?? null,
        contactPhone: params.contactPhone ?? null,
        isDefault: Boolean(params.isDefault),
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "inventory.warehouse_created",
        targetType: "inventory_warehouse",
        targetId: created.id,
        metadata: { code: created.code },
      },
      tx
    );

    return created;
  });
}

export async function listInventoryItems(params: {
  companyId: string;
  itemType?: InventoryItemType;
  categoryId?: string;
  activeOnly?: boolean;
  search?: string;
}) {
  const rows = await getDb()
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.companyId, params.companyId))
    .orderBy(asc(inventoryItems.sku));

  const balances = await getDb()
    .select({
      itemId: inventoryStockBalances.itemId,
      totalQty: sql<string>`COALESCE(SUM(${inventoryStockBalances.quantityOnHand}), 0)`,
      totalValue: sql<string>`COALESCE(SUM(${inventoryStockBalances.totalValue}), 0)`,
    })
    .from(inventoryStockBalances)
    .where(eq(inventoryStockBalances.companyId, params.companyId))
    .groupBy(inventoryStockBalances.itemId);

  const balMap = new Map(balances.map((b) => [b.itemId, b]));
  const q = params.search?.trim().toLowerCase();

  return rows
    .filter((r) => {
      if (params.itemType && r.itemType !== params.itemType) return false;
      if (params.categoryId && r.categoryId !== params.categoryId) return false;
      if (params.activeOnly && !r.isActive) return false;
      if (q && !r.sku.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) return false;
      return true;
    })
    .map((r) => ({
      ...r,
      quantityOnHand: toFixedMoney4(balMap.get(r.id)?.totalQty ?? "0"),
      inventoryValue: toFixedMoney4(balMap.get(r.id)?.totalValue ?? "0"),
    }));
}

export async function createInventoryItem(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  sku: string;
  name: string;
  description?: string | null;
  itemType: InventoryItemType;
  valuationMethod?: InventoryValuationMethod;
  categoryId?: string | null;
  baseUnitId?: string | null;
  baseUnitCode?: string;
  barcode?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  inventoryAssetAccountId?: string | null;
  cogsAccountId?: string | null;
  salesRevenueAccountId?: string | null;
  purchaseExpenseAccountId?: string | null;
  preferredSupplierId?: string | null;
  reorderThreshold?: string | number;
  reorderQuantity?: string | number;
  defaultCost?: string | number;
  sellingPrice?: string | number;
}) {
  const settings = await getOrInitInventorySettings(params.companyId);
  const sku = params.sku.trim().toUpperCase();
  if (!sku) throw new ValidationError("SKU is required.");

  const [existing] = await getDb()
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.companyId, params.companyId), eq(inventoryItems.sku, sku)));
  if (existing) throw new ConflictError(`SKU ${sku} already exists in this company.`);

  let unitCode = (params.baseUnitCode ?? "PCS").trim().toUpperCase();
  if (params.baseUnitId) {
    const [unit] = await getDb()
      .select()
      .from(inventoryUnits)
      .where(and(eq(inventoryUnits.id, params.baseUnitId), eq(inventoryUnits.companyId, params.companyId)));
    if (!unit) throw new ValidationError("Base unit does not belong to this company.");
    unitCode = unit.code;
  }

  if (params.categoryId) {
    const [cat] = await getDb()
      .select()
      .from(inventoryCategories)
      .where(
        and(
          eq(inventoryCategories.id, params.categoryId),
          eq(inventoryCategories.companyId, params.companyId)
        )
      );
    if (!cat) throw new ValidationError("Category does not belong to this company.");
  }

  if (params.preferredSupplierId) {
    const [sup] = await getDb()
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.preferredSupplierId), eq(contacts.companyId, params.companyId)));
    if (!sup) throw new ValidationError("Preferred supplier does not belong to this company.");
  }

  const assetAccId = params.inventoryAssetAccountId ?? settings.defaultInventoryAssetAccountId;
  const cogsAccId = params.cogsAccountId ?? settings.defaultCogsAccountId;
  const salesAccId = params.salesRevenueAccountId ?? settings.defaultSalesAccountId;

  await Promise.all([
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: assetAccId,
      expectedCategory: "ASSET",
      label: "Inventory Asset",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: cogsAccId,
      expectedCategory: "EXPENSE",
      label: "COGS",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: salesAccId,
      expectedCategory: "INCOME",
      label: "Sales Revenue",
    }),
    validateCompanyAccount({
      companyId: params.companyId,
      accountId: params.purchaseExpenseAccountId,
      expectedCategory: "EXPENSE",
      label: "Purchase Expense",
    }),
  ]);

  const [created] = await getDb()
    .insert(inventoryItems)
    .values({
      companyId: params.companyId,
      sku,
      name: params.name.trim(),
      description: params.description ?? null,
      itemType: params.itemType,
      valuationMethod: params.valuationMethod ?? settings.defaultValuationMethod,
      categoryId: params.categoryId ?? null,
      baseUnitId: params.baseUnitId ?? null,
      baseUnitCode: unitCode,
      barcode: params.barcode ?? null,
      manufacturer: params.manufacturer ?? null,
      model: params.model ?? null,
      inventoryAssetAccountId: assetAccId ?? null,
      cogsAccountId: cogsAccId ?? null,
      salesRevenueAccountId: salesAccId ?? null,
      purchaseExpenseAccountId: params.purchaseExpenseAccountId ?? null,
      preferredSupplierId: params.preferredSupplierId ?? null,
      reorderThreshold: toFixedMoney4(params.reorderThreshold ?? 0),
      reorderQuantity: toFixedMoney4(params.reorderQuantity ?? 0),
      defaultCost: toFixedMoney4(params.defaultCost ?? 0),
      sellingPrice: toFixedMoney4(params.sellingPrice ?? 0),
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.item_created",
    targetType: "inventory_item",
    targetId: created.id,
    metadata: { sku: created.sku, itemType: created.itemType, valuationMethod: created.valuationMethod },
  });

  return created;
}

export async function updateInventoryItem(params: {
  organizationId: string;
  companyId: string;
  itemId: string;
  actorUserId: string;
  name?: string;
  description?: string | null;
  valuationMethod?: InventoryValuationMethod;
  reorderThreshold?: string | number;
  reorderQuantity?: string | number;
  defaultCost?: string | number;
  sellingPrice?: string | number;
  isActive?: boolean;
}) {
  const db = getDb();
  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.id, params.itemId), eq(inventoryItems.companyId, params.companyId)));
  if (!item) throw new NotFoundError("Inventory item not found.");

  // Enforce costing method lock once posted stock movements exist
  if (params.valuationMethod && params.valuationMethod !== item.valuationMethod) {
    const [movementCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(inventoryMovements)
      .where(and(eq(inventoryMovements.companyId, params.companyId), eq(inventoryMovements.itemId, item.id)));

    if ((movementCount?.count ?? 0) > 0) {
      throw new ConflictError(
        `Cannot change valuation method for ${item.sku} after stock movements have been posted.`
      );
    }
  }

  const [updated] = await db
    .update(inventoryItems)
    .set({
      ...(params.name !== undefined ? { name: params.name.trim() } : {}),
      ...(params.description !== undefined ? { description: params.description } : {}),
      ...(params.valuationMethod ? { valuationMethod: params.valuationMethod } : {}),
      ...(params.reorderThreshold !== undefined
        ? { reorderThreshold: toFixedMoney4(params.reorderThreshold) }
        : {}),
      ...(params.reorderQuantity !== undefined
        ? { reorderQuantity: toFixedMoney4(params.reorderQuantity) }
        : {}),
      ...(params.defaultCost !== undefined ? { defaultCost: toFixedMoney4(params.defaultCost) } : {}),
      ...(params.sellingPrice !== undefined ? { sellingPrice: toFixedMoney4(params.sellingPrice) } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(inventoryItems.id, item.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.item_updated",
    targetType: "inventory_item",
    targetId: updated.id,
  });

  return updated;
}

export async function getInventoryItemDetail(params: { companyId: string; itemId: string }) {
  const db = getDb();
  const [item] = await db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.id, params.itemId), eq(inventoryItems.companyId, params.companyId)));
  if (!item) throw new NotFoundError("Inventory item not found.");

  const [balances, movements] = await Promise.all([
    db
      .select()
      .from(inventoryStockBalances)
      .where(and(eq(inventoryStockBalances.companyId, params.companyId), eq(inventoryStockBalances.itemId, item.id))),
    db
      .select()
      .from(inventoryMovements)
      .where(and(eq(inventoryMovements.companyId, params.companyId), eq(inventoryMovements.itemId, item.id)))
      .orderBy(sql`${inventoryMovements.transactionDate} DESC, ${inventoryMovements.createdAt} DESC`)
      .limit(50),
  ]);

  return { item, balances, movements };
}
