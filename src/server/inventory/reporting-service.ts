import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  inventoryCostLayers,
  inventoryItems,
  inventoryMovements,
  inventoryStockBalances,
  inventoryWarehouses,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { computeInventoryAgingBuckets } from "./costing-engine";
import { getOrInitInventorySettings } from "./master-service";

export async function getInventorySummary(companyId: string) {
  const db = getDb();
  const [items, warehouses, balances, recentMovements] = await Promise.all([
    db.select().from(inventoryItems).where(eq(inventoryItems.companyId, companyId)),
    db.select().from(inventoryWarehouses).where(eq(inventoryWarehouses.companyId, companyId)),
    db.select().from(inventoryStockBalances).where(eq(inventoryStockBalances.companyId, companyId)),
    db
      .select({
        movement: inventoryMovements,
        sku: inventoryItems.sku,
        itemName: inventoryItems.name,
        warehouseCode: inventoryWarehouses.code,
      })
      .from(inventoryMovements)
      .innerJoin(inventoryItems, eq(inventoryMovements.itemId, inventoryItems.id))
      .innerJoin(inventoryWarehouses, eq(inventoryMovements.warehouseId, inventoryWarehouses.id))
      .where(eq(inventoryMovements.companyId, companyId))
      .orderBy(desc(inventoryMovements.transactionDate), desc(inventoryMovements.createdAt))
      .limit(12),
  ]);

  const inventoryTracked = items.filter((i) => i.itemType === "INVENTORY" && i.isActive);
  const qtyByItem = new Map<string, ReturnType<typeof toDecimal>>();
  const valByWarehouse = new Map<string, ReturnType<typeof toDecimal>>();
  let totalQuantity = toDecimal(0);
  let totalValuation = toDecimal(0);

  for (const b of balances) {
    const q = toDecimal(b.quantityOnHand);
    const v = toDecimal(b.totalValue);
    totalQuantity = totalQuantity.plus(q);
    totalValuation = totalValuation.plus(v);
    qtyByItem.set(b.itemId, (qtyByItem.get(b.itemId) ?? toDecimal(0)).plus(q));
    valByWarehouse.set(b.warehouseId, (valByWarehouse.get(b.warehouseId) ?? toDecimal(0)).plus(v));
  }

  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of inventoryTracked) {
    const onHand = qtyByItem.get(item.id) ?? toDecimal(0);
    const threshold = toDecimal(item.reorderThreshold);
    if (onHand.lte(0)) outOfStockCount += 1;
    else if (threshold.gt(0) && onHand.lte(threshold)) lowStockCount += 1;
  }

  return {
    totalUniqueItems: inventoryTracked.length,
    totalCatalogItems: items.length,
    totalWarehouses: warehouses.filter((w) => w.isActive).length,
    totalQuantity: toFixedMoney4(totalQuantity),
    totalValuation: toFixedMoney4(totalValuation),
    lowStockCount,
    outOfStockCount,
    stockByWarehouse: warehouses.map((w) => ({
      warehouseId: w.id,
      code: w.code,
      name: w.name,
      totalValue: toFixedMoney4(valByWarehouse.get(w.id) ?? toDecimal(0)),
    })),
    recentMovements,
  };
}

export async function getStockOnHandReport(params: {
  companyId: string;
  warehouseId?: string;
  itemId?: string;
}) {
  const db = getDb();
  const rows = await db
    .select({
      balance: inventoryStockBalances,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
      baseUnitCode: inventoryItems.baseUnitCode,
      valuationMethod: inventoryItems.valuationMethod,
      reorderThreshold: inventoryItems.reorderThreshold,
      warehouseCode: inventoryWarehouses.code,
      warehouseName: inventoryWarehouses.name,
    })
    .from(inventoryStockBalances)
    .innerJoin(inventoryItems, eq(inventoryStockBalances.itemId, inventoryItems.id))
    .innerJoin(inventoryWarehouses, eq(inventoryStockBalances.warehouseId, inventoryWarehouses.id))
    .where(
      and(
        eq(inventoryStockBalances.companyId, params.companyId),
        ...(params.warehouseId ? [eq(inventoryStockBalances.warehouseId, params.warehouseId)] : []),
        ...(params.itemId ? [eq(inventoryStockBalances.itemId, params.itemId)] : [])
      )
    )
    .orderBy(asc(inventoryItems.sku), asc(inventoryWarehouses.code));

  return rows.map((r) => {
    const onHand = toDecimal(r.balance.quantityOnHand);
    const reserved = toDecimal(r.balance.quantityReserved);
    return {
      itemId: r.balance.itemId,
      sku: r.sku,
      itemName: r.itemName,
      warehouseId: r.balance.warehouseId,
      warehouseCode: r.warehouseCode,
      warehouseName: r.warehouseName,
      baseUnitCode: r.baseUnitCode,
      valuationMethod: r.valuationMethod,
      quantityOnHand: r.balance.quantityOnHand,
      quantityReserved: r.balance.quantityReserved,
      quantityAvailable: toFixedMoney4(onHand.minus(reserved)),
      averageUnitCost: r.balance.averageUnitCost,
      totalValue: r.balance.totalValue,
      belowReorder:
        toDecimal(r.reorderThreshold).gt(0) && onHand.lte(toDecimal(r.reorderThreshold)),
    };
  });
}

export async function getInventoryValuationReport(params: {
  companyId: string;
  warehouseId?: string;
}) {
  const db = getDb();
  const [stockRows, openLayers] = await Promise.all([
    getStockOnHandReport({ companyId: params.companyId, warehouseId: params.warehouseId }),
    db
      .select()
      .from(inventoryCostLayers)
      .where(
        and(
          eq(inventoryCostLayers.companyId, params.companyId),
          eq(inventoryCostLayers.status, "OPEN"),
          ...(params.warehouseId ? [eq(inventoryCostLayers.warehouseId, params.warehouseId)] : [])
        )
      )
      .orderBy(asc(inventoryCostLayers.receiptDate), asc(inventoryCostLayers.createdAt)),
  ]);

  const layersByKey = new Map<string, typeof openLayers>();
  for (const l of openLayers) {
    const key = `${l.itemId}:${l.warehouseId}`;
    const arr = layersByKey.get(key) ?? [];
    arr.push(l);
    layersByKey.set(key, arr);
  }

  let grandTotalValue = toDecimal(0);
  const rows = stockRows.map((row) => {
    grandTotalValue = grandTotalValue.plus(toDecimal(row.totalValue));
    return {
      ...row,
      fifoLayers:
        row.valuationMethod === "FIFO"
          ? layersByKey.get(`${row.itemId}:${row.warehouseId}`) ?? []
          : [],
    };
  });

  return {
    valuationDate: new Date().toISOString().slice(0, 10),
    totalValuation: toFixedMoney4(grandTotalValue),
    rows,
  };
}

export async function getStockMovementReport(params: {
  companyId: string;
  itemId?: string;
  warehouseId?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
}) {
  const db = getDb();
  const conditions = [eq(inventoryMovements.companyId, params.companyId)];
  if (params.itemId) conditions.push(eq(inventoryMovements.itemId, params.itemId));
  if (params.warehouseId) conditions.push(eq(inventoryMovements.warehouseId, params.warehouseId));
  if (params.startDate) conditions.push(gte(inventoryMovements.transactionDate, params.startDate));
  if (params.endDate) conditions.push(lte(inventoryMovements.transactionDate, params.endDate));

  return db
    .select({
      movement: inventoryMovements,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(inventoryMovements)
    .innerJoin(inventoryItems, eq(inventoryMovements.itemId, inventoryItems.id))
    .innerJoin(inventoryWarehouses, eq(inventoryMovements.warehouseId, inventoryWarehouses.id))
    .where(and(...conditions))
    .orderBy(desc(inventoryMovements.transactionDate), desc(inventoryMovements.createdAt))
    .limit(Math.min(params.limit ?? 100, 500));
}

export async function getInventoryAgingReport(params: {
  companyId: string;
  asOfDate?: string;
}) {
  const asOfDate = params.asOfDate ?? new Date().toISOString().slice(0, 10);
  const layers = await getDb()
    .select({
      layer: inventoryCostLayers,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
      valuationMethod: inventoryItems.valuationMethod,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(inventoryCostLayers)
    .innerJoin(inventoryItems, eq(inventoryCostLayers.itemId, inventoryItems.id))
    .innerJoin(inventoryWarehouses, eq(inventoryCostLayers.warehouseId, inventoryWarehouses.id))
    .where(
      and(
        eq(inventoryCostLayers.companyId, params.companyId),
        eq(inventoryCostLayers.status, "OPEN")
      )
    );

  const summary = computeInventoryAgingBuckets({
    layers: layers.map((l) => ({
      receiptDate: l.layer.receiptDate,
      remainingQuantity: l.layer.remainingQuantity,
      remainingValue: l.layer.remainingValue,
    })),
    asOfDate,
  });

  return { asOfDate, summary, openLayerCount: layers.length };
}

export async function getReorderReport(companyId: string) {
  const db = getDb();
  const [items, balances, suppliers] = await Promise.all([
    db
      .select()
      .from(inventoryItems)
      .where(
        and(
          eq(inventoryItems.companyId, companyId),
          eq(inventoryItems.itemType, "INVENTORY"),
          eq(inventoryItems.isActive, true)
        )
      ),
    db
      .select({
        itemId: inventoryStockBalances.itemId,
        qty: sql<string>`COALESCE(SUM(${inventoryStockBalances.quantityOnHand} - ${inventoryStockBalances.quantityReserved}), 0)`,
      })
      .from(inventoryStockBalances)
      .where(eq(inventoryStockBalances.companyId, companyId))
      .groupBy(inventoryStockBalances.itemId),
    db.select().from(contacts).where(eq(contacts.companyId, companyId)),
  ]);

  const qtyMap = new Map(balances.map((b) => [b.itemId, toDecimal(b.qty)]));
  const supMap = new Map(suppliers.map((s) => [s.id, s.displayName]));

  return items
    .filter((item) => {
      const available = qtyMap.get(item.id) ?? toDecimal(0);
      const threshold = toDecimal(item.reorderThreshold);
      return threshold.gt(0) && available.lte(threshold);
    })
    .map((item) => {
      const available = qtyMap.get(item.id) ?? toDecimal(0);
      return {
        itemId: item.id,
        sku: item.sku,
        name: item.name,
        baseUnitCode: item.baseUnitCode,
        availableQuantity: toFixedMoney4(available),
        reorderThreshold: item.reorderThreshold,
        suggestedReorderQuantity: item.reorderQuantity,
        preferredSupplierName: item.preferredSupplierId
          ? supMap.get(item.preferredSupplierId) ?? null
          : null,
      };
    });
}

export async function getInventoryGlReconciliation(companyId: string) {
  const db = getDb();
  const [settings, items, balances] = await Promise.all([
    getOrInitInventorySettings(companyId),
    db
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.companyId, companyId), eq(inventoryItems.itemType, "INVENTORY"))),
    db.select().from(inventoryStockBalances).where(eq(inventoryStockBalances.companyId, companyId)),
  ]);

  const assetAccountIds = new Set<string>();
  if (settings.defaultInventoryAssetAccountId) {
    assetAccountIds.add(settings.defaultInventoryAssetAccountId);
  }
  for (const i of items) {
    if (i.inventoryAssetAccountId) assetAccountIds.add(i.inventoryAssetAccountId);
  }

  const subledgerValuation = balances.reduce(
    (sum, b) => sum.plus(toDecimal(b.totalValue)),
    toDecimal(0)
  );

  let glInventoryBalance = toDecimal(0);
  const accountBreakdown: Array<{
    accountId: string;
    code: string;
    name: string;
    glBalance: string;
  }> = [];

  if (assetAccountIds.size > 0) {
    const accIds = Array.from(assetAccountIds);
    const [accRows, glRows] = await Promise.all([
      db.select().from(accounts).where(and(eq(accounts.companyId, companyId), inArray(accounts.id, accIds))),
      db
        .select({
          accountId: journalLines.accountId,
          debits: sql<string>`COALESCE(SUM(${journalLines.debitAmount}), 0)`,
          credits: sql<string>`COALESCE(SUM(${journalLines.creditAmount}), 0)`,
        })
        .from(journalLines)
        .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
        .where(
          and(
            eq(journalEntries.companyId, companyId),
            inArray(journalEntries.status, ["POSTED", "REVERSED"]),
            inArray(journalLines.accountId, accIds)
          )
        )
        .groupBy(journalLines.accountId),
    ]);

    const glMap = new Map(glRows.map((g) => [g.accountId, toDecimal(g.debits).minus(toDecimal(g.credits))]));
    for (const acc of accRows) {
      const bal = glMap.get(acc.id) ?? toDecimal(0);
      glInventoryBalance = glInventoryBalance.plus(bal);
      accountBreakdown.push({
        accountId: acc.id,
        code: acc.code,
        name: acc.name,
        glBalance: toFixedMoney4(bal),
      });
    }
  }

  const difference = subledgerValuation.minus(glInventoryBalance);

  return {
    asOfDate: new Date().toISOString().slice(0, 10),
    subledgerValuation: toFixedMoney4(subledgerValuation),
    glInventoryBalance: toFixedMoney4(glInventoryBalance),
    difference: toFixedMoney4(difference),
    isReconciled: difference.abs().lte(toDecimal("0.01")),
    accountBreakdown,
  };
}

export async function getCogsReport(params: {
  companyId: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const conditions = [
    eq(inventoryMovements.companyId, params.companyId),
    eq(inventoryMovements.movementType, "SALES_ISSUE"),
  ];
  if (params.startDate) conditions.push(gte(inventoryMovements.transactionDate, params.startDate));
  if (params.endDate) conditions.push(lte(inventoryMovements.transactionDate, params.endDate));

  const rows = await db
    .select({
      movement: inventoryMovements,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(inventoryMovements)
    .innerJoin(inventoryItems, eq(inventoryMovements.itemId, inventoryItems.id))
    .innerJoin(inventoryWarehouses, eq(inventoryMovements.warehouseId, inventoryWarehouses.id))
    .where(and(...conditions))
    .orderBy(desc(inventoryMovements.transactionDate), desc(inventoryMovements.createdAt));

  const totalCogs = rows.reduce((sum, r) => sum.plus(toDecimal(r.movement.totalCost)), toDecimal(0));

  return {
    totalCogs: toFixedMoney4(totalCogs),
    rows: rows.map((r) => ({
      movementId: r.movement.id,
      transactionDate: r.movement.transactionDate,
      referenceNumber: r.movement.referenceNumber,
      sourceType: r.movement.sourceType,
      sourceId: r.movement.sourceId,
      sku: r.sku,
      itemName: r.itemName,
      warehouseCode: r.warehouseCode,
      quantitySold: toFixedMoney4(toDecimal(r.movement.quantityDelta).abs()),
      valuationMethod: r.movement.valuationMethod,
      unitCost: r.movement.unitCost,
      totalCogs: r.movement.totalCost,
      journalEntryId: r.movement.journalEntryId,
    })),
  };
}
