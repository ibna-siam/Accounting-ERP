import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  inventoryCostLayers,
  inventoryItems,
  inventoryMovements,
  inventoryStockBalances,
  inventoryWarehouses,
  type InventoryMovementType,
  type InventorySourceType,
  type InventoryValuationMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { evaluateBudgetControlForLines } from "@/server/budgets/control-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  computeFifoIssue,
  computeWeightedAverageIssue,
  computeWeightedAverageReceipt,
  toFixedUnitCost8,
} from "./costing-engine";
import { getOrInitInventorySettings } from "./master-service";

async function resolveInventoryItemAndWarehouse(params: {
  companyId: string;
  itemId: string;
  warehouseId: string;
}) {
  const db = getDb();
  const [[item], [warehouse]] = await Promise.all([
    db
      .select()
      .from(inventoryItems)
      .where(and(eq(inventoryItems.id, params.itemId), eq(inventoryItems.companyId, params.companyId))),
    db
      .select()
      .from(inventoryWarehouses)
      .where(
        and(
          eq(inventoryWarehouses.id, params.warehouseId),
          eq(inventoryWarehouses.companyId, params.companyId)
        )
      ),
  ]);

  if (!item) throw new NotFoundError("Inventory item not found in this company.");
  if (!item.isActive) throw new ValidationError(`Item ${item.sku} is inactive.`);
  if (item.itemType !== "INVENTORY") {
    throw new ValidationError(
      `Item ${item.sku} has type ${item.itemType}. Only INVENTORY-tracked items can record stock movements.`
    );
  }
  if (!warehouse) throw new NotFoundError("Warehouse not found in this company.");
  if (!warehouse.isActive) throw new ValidationError(`Warehouse ${warehouse.code} is inactive.`);

  return { item, warehouse };
}

export interface RecordStockReceiptInput {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  itemId: string;
  warehouseId: string;
  quantity: string | number;
  unitCost: string | number;
  transactionDate: string;
  movementType:
    | "OPENING_STOCK"
    | "PURCHASE_RECEIPT"
    | "CUSTOMER_RETURN"
    | "ADJUSTMENT_INCREASE"
    | "TRANSFER_IN";
  sourceType: InventorySourceType;
  sourceId?: string | null;
  sourceLineId?: string | null;
  referenceNumber?: string | null;
  notes?: string | null;
  offsetAccountId?: string | null;
  skipJournalPosting?: boolean;
  idempotencyKey: string;
}

export async function recordStockReceipt(input: RecordStockReceiptInput) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.companyId, input.companyId),
        eq(inventoryMovements.idempotencyKey, input.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const { item, warehouse } = await resolveInventoryItemAndWarehouse({
    companyId: input.companyId,
    itemId: input.itemId,
    warehouseId: input.warehouseId,
  });

  const settings = await getOrInitInventorySettings(input.companyId);
  const qty = toDecimal(input.quantity);
  const unitCost = toDecimal(input.unitCost);
  if (qty.lte(0)) throw new ValidationError("Receipt quantity must be greater than zero.");
  if (unitCost.isNegative()) throw new ValidationError("Receipt unit cost cannot be negative.");

  const totalCost = qty.times(unitCost).toDecimalPlaces(4);
  const inventoryAssetAccountId =
    item.inventoryAssetAccountId ?? settings.defaultInventoryAssetAccountId;

  let journalEntryId: string | null = null;
  if (!input.skipJournalPosting && totalCost.gt(0)) {
    const creditAccountId =
      input.offsetAccountId ??
      (input.movementType === "OPENING_STOCK"
        ? settings.defaultOpeningEquityAccountId
        : input.movementType === "CUSTOMER_RETURN"
          ? item.cogsAccountId ?? settings.defaultCogsAccountId
          : settings.defaultAdjustmentAccountId);

    if (!inventoryAssetAccountId || !creditAccountId) {
      throw new ValidationError(
        "Inventory Asset account and offset account must be configured before posting valued stock receipts."
      );
    }

    const posted = await AccountingPostingService.postJournal({
      organizationId: input.organizationId,
      companyId: input.companyId,
      idempotencyKey: `inv-rcpt-je-${input.idempotencyKey}`,
      directInput: {
        transactionDate: input.transactionDate,
        referenceNumber: input.referenceNumber ?? `${input.movementType}-${item.sku}`,
        description: `Inventory ${input.movementType} — ${item.sku} (${toFixedMoney4(qty)} ${item.baseUnitCode}) @ ${warehouse.code}`,
        sourceType: input.movementType === "OPENING_STOCK" ? "OPENING_BALANCE" : "SYSTEM",
        sourceId: input.sourceId ?? null,
        lines: [
          {
            accountId: inventoryAssetAccountId,
            description: `Inventory receipt ${item.sku}`,
            debitAmount: toFixedMoney4(totalCost),
            creditAmount: "0.0000",
          },
          {
            accountId: creditAccountId,
            description: `Offset for ${input.movementType} (${item.sku})`,
            debitAmount: "0.0000",
            creditAmount: toFixedMoney4(totalCost),
          },
        ],
      },
    });
    journalEntryId = posted.id;
  }

  return withTransaction(async (tx) => {
    // Ensure balance row exists and lock FOR UPDATE
    await tx
      .insert(inventoryStockBalances)
      .values({
        companyId: input.companyId,
        itemId: item.id,
        warehouseId: warehouse.id,
      })
      .onConflictDoNothing();

    const [bal] = await tx
      .select()
      .from(inventoryStockBalances)
      .where(
        and(
          eq(inventoryStockBalances.companyId, input.companyId),
          eq(inventoryStockBalances.itemId, item.id),
          eq(inventoryStockBalances.warehouseId, warehouse.id)
        )
      )
      .for("update");

    const wac = computeWeightedAverageReceipt({
      existingQty: bal.quantityOnHand,
      existingValue: bal.totalValue,
      receiptQty: qty,
      receiptUnitCost: unitCost,
    });

    const [movement] = await tx
      .insert(inventoryMovements)
      .values({
        companyId: input.companyId,
        itemId: item.id,
        warehouseId: warehouse.id,
        movementType: input.movementType,
        transactionDate: input.transactionDate,
        quantityDelta: toFixedMoney4(qty),
        baseUnitCode: item.baseUnitCode,
        unitCost: toFixedUnitCost8(unitCost),
        totalCost: wac.receiptTotalCost,
        runningQuantity: wac.newQty,
        valuationMethod: item.valuationMethod,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        sourceLineId: input.sourceLineId ?? null,
        referenceNumber: input.referenceNumber ?? null,
        notes: input.notes ?? null,
        journalEntryId,
        idempotencyKey: input.idempotencyKey,
        createdByUserId: input.actorUserId,
      })
      .returning();

    // Always record a FIFO cost layer for FIFO items (and for receipt-age tracking)
    await tx.insert(inventoryCostLayers).values({
      companyId: input.companyId,
      itemId: item.id,
      warehouseId: warehouse.id,
      receiptMovementId: movement.id,
      receiptDate: input.transactionDate,
      originalQuantity: toFixedMoney4(qty),
      remainingQuantity: toFixedMoney4(qty),
      unitCost: toFixedUnitCost8(unitCost),
      remainingValue: wac.receiptTotalCost,
      status: "OPEN",
    });

    await tx
      .update(inventoryStockBalances)
      .set({
        quantityOnHand: wac.newQty,
        averageUnitCost: wac.newAverageUnitCost,
        totalValue: wac.newValue,
        lastMovementAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(inventoryStockBalances.id, bal.id));

    await recordAuditEvent(
      {
        organizationId: input.organizationId,
        companyId: input.companyId,
        actorUserId: input.actorUserId,
        eventType: "inventory.movement_posted",
        targetType: "inventory_movement",
        targetId: movement.id,
        metadata: {
          sku: item.sku,
          warehouseCode: warehouse.code,
          movementType: movement.movementType,
          quantityDelta: movement.quantityDelta,
          totalCost: movement.totalCost,
          journalEntryId,
        },
      },
      tx
    );

    return movement;
  });
}

export interface RecordStockIssueInput {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  itemId: string;
  warehouseId: string;
  quantity: string | number;
  transactionDate: string;
  movementType:
    | "SALES_ISSUE"
    | "SUPPLIER_RETURN"
    | "ADJUSTMENT_DECREASE"
    | "WRITE_OFF"
    | "TRANSFER_OUT";
  sourceType: InventorySourceType;
  sourceId?: string | null;
  sourceLineId?: string | null;
  referenceNumber?: string | null;
  notes?: string | null;
  debitAccountId?: string | null;
  skipJournalPosting?: boolean;
  idempotencyKey: string;
}

export async function recordStockIssue(input: RecordStockIssueInput) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.companyId, input.companyId),
        eq(inventoryMovements.idempotencyKey, input.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const { item, warehouse } = await resolveInventoryItemAndWarehouse({
    companyId: input.companyId,
    itemId: input.itemId,
    warehouseId: input.warehouseId,
  });

  const settings = await getOrInitInventorySettings(input.companyId);
  const qty = toDecimal(input.quantity);
  if (qty.lte(0)) throw new ValidationError("Issue quantity must be greater than zero.");

  const method = item.valuationMethod as InventoryValuationMethod;

  // Phase 1: Lock balance + layers inside transaction to compute exact cost & consume layers
  const movement = await withTransaction(async (tx) => {
    const [bal] = await tx
      .select()
      .from(inventoryStockBalances)
      .where(
        and(
          eq(inventoryStockBalances.companyId, input.companyId),
          eq(inventoryStockBalances.itemId, item.id),
          eq(inventoryStockBalances.warehouseId, warehouse.id)
        )
      )
      .for("update");

    const existingQty = toDecimal(bal?.quantityOnHand ?? 0);
    const existingValue = toDecimal(bal?.totalValue ?? 0);
    const currentAvg = toDecimal(bal?.averageUnitCost ?? 0);

    if (!settings.allowNegativeStock && existingQty.lt(qty)) {
      throw new ValidationError(
        `Insufficient stock for ${item.sku} in ${warehouse.code}: requested ${toFixedMoney4(qty)}, available ${toFixedMoney4(existingQty)}.`
      );
    }

    let unitCostFixed: string;
    let totalCostFixed: string;
    let nextQtyFixed: string;
    let nextValueFixed: string;
    let nextAvgFixed: string;

    if (method === "FIFO") {
      const openLayers = await tx
        .select()
        .from(inventoryCostLayers)
        .where(
          and(
            eq(inventoryCostLayers.companyId, input.companyId),
            eq(inventoryCostLayers.itemId, item.id),
            eq(inventoryCostLayers.warehouseId, warehouse.id),
            eq(inventoryCostLayers.status, "OPEN")
          )
        )
        .orderBy(asc(inventoryCostLayers.receiptDate), asc(inventoryCostLayers.createdAt))
        .for("update");

      const fifo = computeFifoIssue({
        layers: openLayers,
        issueQty: qty,
        allowNegativeStock: settings.allowNegativeStock,
      });

      for (const c of fifo.consumptions) {
        await tx
          .update(inventoryCostLayers)
          .set({
            remainingQuantity: c.newRemainingQuantity,
            remainingValue: c.newRemainingValue,
            status: c.exhausted ? "EXHAUSTED" : "OPEN",
            updatedAt: new Date(),
          })
          .where(eq(inventoryCostLayers.id, c.layerId));
      }

      unitCostFixed = fifo.blendedUnitCost;
      totalCostFixed = fifo.totalCost;
      const newQty = existingQty.minus(qty);
      const newVal = existingValue.minus(toDecimal(fifo.totalCost));
      nextQtyFixed = toFixedMoney4(newQty);
      nextValueFixed = toFixedMoney4(newVal.lt(0) ? 0 : newVal);
      nextAvgFixed = newQty.gt(0)
        ? toFixedUnitCost8(newVal.div(newQty))
        : "0.00000000";
    } else {
      const wac = computeWeightedAverageIssue({
        existingQty,
        existingValue,
        currentAverageUnitCost: currentAvg,
        issueQty: qty,
        allowNegativeStock: settings.allowNegativeStock,
      });

      unitCostFixed = wac.unitCost;
      totalCostFixed = wac.totalCost;
      nextQtyFixed = wac.newQty;
      nextValueFixed = wac.newValue;
      nextAvgFixed = wac.newAverageUnitCost;
    }

    const [created] = await tx
      .insert(inventoryMovements)
      .values({
        companyId: input.companyId,
        itemId: item.id,
        warehouseId: warehouse.id,
        movementType: input.movementType,
        transactionDate: input.transactionDate,
        quantityDelta: toFixedMoney4(qty.negated()),
        baseUnitCode: item.baseUnitCode,
        unitCost: unitCostFixed,
        totalCost: totalCostFixed,
        runningQuantity: nextQtyFixed,
        valuationMethod: method,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        sourceLineId: input.sourceLineId ?? null,
        referenceNumber: input.referenceNumber ?? null,
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey,
        createdByUserId: input.actorUserId,
      })
      .returning();

    if (bal) {
      await tx
        .update(inventoryStockBalances)
        .set({
          quantityOnHand: nextQtyFixed,
          averageUnitCost: nextAvgFixed,
          totalValue: nextValueFixed,
          lastMovementAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(inventoryStockBalances.id, bal.id));
    }

    return created;
  });

  // Phase 2: Post GL journal via AccountingPostingService when valued & not internal transfer
  const totalCostDec = toDecimal(movement.totalCost);
  if (!input.skipJournalPosting && totalCostDec.gt(0)) {
    const inventoryAssetAccountId =
      item.inventoryAssetAccountId ?? settings.defaultInventoryAssetAccountId;
    const debitAccountId =
      input.debitAccountId ??
      (input.movementType === "SALES_ISSUE"
        ? item.cogsAccountId ?? settings.defaultCogsAccountId
        : settings.defaultAdjustmentAccountId);

    if (!inventoryAssetAccountId || !debitAccountId) {
      throw new ValidationError(
        "Inventory Asset and COGS/Adjustment accounts must be configured before posting valued stock issues."
      );
    }

    // Check Phase 12 Budget Controls for expense/write-off/COGS account
    const budgetCheck = await evaluateBudgetControlForLines({
      companyId: input.companyId,
      transactionDate: input.transactionDate,
      lines: [{ accountId: debitAccountId, amount: movement.totalCost }],
    });
    if (budgetCheck.hasBlockingBreach) {
      const v = budgetCheck.findings.find((f) => f.blocked) ?? budgetCheck.findings[0];
      throw new ValidationError(
        `Budget control BLOCKING violation on account ${v.accountCode} (${v.periodKey}): projected utilization ${v.projectedUtilizationPercent ?? "N/A"}%.`
      );
    }

    const posted = await AccountingPostingService.postJournal({
      organizationId: input.organizationId,
      companyId: input.companyId,
      idempotencyKey: `inv-iss-je-${input.idempotencyKey}`,
      directInput: {
        transactionDate: input.transactionDate,
        referenceNumber: input.referenceNumber ?? `${input.movementType}-${item.sku}`,
        description: `Inventory ${input.movementType} — ${item.sku} (${toFixedMoney4(qty)} ${item.baseUnitCode}) @ ${warehouse.code}`,
        sourceType: "SYSTEM",
        sourceId: input.sourceId ?? movement.id,
        lines: [
          {
            accountId: debitAccountId,
            description: `${input.movementType} cost for ${item.sku}`,
            debitAmount: movement.totalCost,
            creditAmount: "0.0000",
          },
          {
            accountId: inventoryAssetAccountId,
            description: `Inventory reduction ${item.sku}`,
            debitAmount: "0.0000",
            creditAmount: movement.totalCost,
          },
        ],
      },
    });

    await db
      .update(inventoryMovements)
      .set({ journalEntryId: posted.id })
      .where(eq(inventoryMovements.id, movement.id));

    movement.journalEntryId = posted.id;
  }

  await recordAuditEvent({
    organizationId: input.organizationId,
    companyId: input.companyId,
    actorUserId: input.actorUserId,
    eventType: "inventory.movement_posted",
    targetType: "inventory_movement",
    targetId: movement.id,
    metadata: {
      sku: item.sku,
      warehouseCode: warehouse.code,
      movementType: movement.movementType,
      quantityDelta: movement.quantityDelta,
      totalCost: movement.totalCost,
      journalEntryId: movement.journalEntryId,
    },
  });

  return movement;
}

export async function reverseStockMovement(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  movementId: string;
  reversalDate: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [original] = await db
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.id, params.movementId),
        eq(inventoryMovements.companyId, params.companyId)
      )
    );
  if (!original) throw new NotFoundError("Inventory movement not found.");
  if (original.movementType === "REVERSAL") {
    throw new ConflictError("A reversal movement cannot be reversed again.");
  }

  const [existingRev] = await db
    .select()
    .from(inventoryMovements)
    .where(
      and(
        eq(inventoryMovements.companyId, params.companyId),
        eq(inventoryMovements.relatedMovementId, original.id),
        eq(inventoryMovements.movementType, "REVERSAL")
      )
    );
  if (existingRev) throw new ConflictError("This inventory movement has already been reversed.");

  const origDelta = toDecimal(original.quantityDelta);
  const absQty = origDelta.abs();

  if (original.journalEntryId) {
    await AccountingPostingService.reverseJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      journalEntryId: original.journalEntryId,
      reversalDate: params.reversalDate,
      reversalReason: params.reason,
      idempotencyKey: `inv-rev-je-${params.idempotencyKey}`,
    });
  }

  // Record offsetting movement without duplicating GL journal
  const revMovement = origDelta.gt(0)
    ? await recordStockIssue({
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        itemId: original.itemId,
        warehouseId: original.warehouseId,
        quantity: toFixedMoney4(absQty),
        transactionDate: params.reversalDate,
        movementType: "ADJUSTMENT_DECREASE",
        sourceType: "REVERSAL",
        sourceId: original.id,
        referenceNumber: `REV-${original.referenceNumber ?? original.id.slice(0, 8)}`,
        notes: `Reversal of movement ${original.id}: ${params.reason}`,
        skipJournalPosting: true,
        idempotencyKey: params.idempotencyKey,
      })
    : await recordStockReceipt({
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        itemId: original.itemId,
        warehouseId: original.warehouseId,
        quantity: toFixedMoney4(absQty),
        unitCost: original.unitCost,
        transactionDate: params.reversalDate,
        movementType: "ADJUSTMENT_INCREASE",
        sourceType: "REVERSAL",
        sourceId: original.id,
        referenceNumber: `REV-${original.referenceNumber ?? original.id.slice(0, 8)}`,
        notes: `Reversal of movement ${original.id}: ${params.reason}`,
        skipJournalPosting: true,
        idempotencyKey: params.idempotencyKey,
      });

  await db
    .update(inventoryMovements)
    .set({
      movementType: "REVERSAL" as InventoryMovementType,
      relatedMovementId: original.id,
    })
    .where(eq(inventoryMovements.id, revMovement.id));

  return { ...revMovement, movementType: "REVERSAL", relatedMovementId: original.id };
}
