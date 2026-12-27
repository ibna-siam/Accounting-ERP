import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  inventoryCountLines,
  inventoryCounts,
  inventoryItems,
  inventorySettings,
  inventoryStockBalances,
  inventoryTransfers,
  inventoryWarehouses,
  type InventoryCountStatus,
  type InventoryTransferStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidCountTransition,
  assertValidTransferTransition,
  toFixedUnitCost8,
} from "./costing-engine";
import { recordStockIssue, recordStockReceipt } from "./ledger-service";
import { getOrInitInventorySettings } from "./master-service";

async function allocateSequence(
  companyId: string,
  kind: "transfer" | "count"
): Promise<string> {
  await getOrInitInventorySettings(companyId);
  return withTransaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(inventorySettings)
      .where(eq(inventorySettings.companyId, companyId))
      .for("update");

    if (kind === "transfer") {
      const code = `${settings.transferPrefix}${String(settings.nextTransferNumber).padStart(4, "0")}`;
      await tx
        .update(inventorySettings)
        .set({ nextTransferNumber: settings.nextTransferNumber + 1, updatedAt: new Date() })
        .where(eq(inventorySettings.id, settings.id));
      return code;
    }

    const code = `${settings.countPrefix}${String(settings.nextCountNumber).padStart(4, "0")}`;
    await tx
      .update(inventorySettings)
      .set({ nextCountNumber: settings.nextCountNumber + 1, updatedAt: new Date() })
      .where(eq(inventorySettings.id, settings.id));
    return code;
  });
}

export async function listTransfers(companyId: string) {
  return getDb()
    .select()
    .from(inventoryTransfers)
    .where(eq(inventoryTransfers.companyId, companyId))
    .orderBy(desc(inventoryTransfers.transferDate), desc(inventoryTransfers.createdAt));
}

export async function initiateWarehouseTransfer(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  sourceWarehouseId: string;
  destinationWarehouseId: string;
  itemId: string;
  quantity: string | number;
  transferDate: string;
  notes?: string | null;
  idempotencyKey: string;
}) {
  if (params.sourceWarehouseId === params.destinationWarehouseId) {
    throw new ValidationError("Source and destination warehouses cannot be the same.");
  }

  const db = getDb();
  const [destWh] = await db
    .select()
    .from(inventoryWarehouses)
    .where(
      and(
        eq(inventoryWarehouses.id, params.destinationWarehouseId),
        eq(inventoryWarehouses.companyId, params.companyId)
      )
    );
  if (!destWh || !destWh.isActive) {
    throw new ValidationError("Destination warehouse not found or inactive in this company.");
  }

  const transferNumber = await allocateSequence(params.companyId, "transfer");

  // Issue stock out of source warehouse without creating artificial COGS/profit
  const outMovement = await recordStockIssue({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    itemId: params.itemId,
    warehouseId: params.sourceWarehouseId,
    quantity: params.quantity,
    transactionDate: params.transferDate,
    movementType: "TRANSFER_OUT",
    sourceType: "TRANSFER",
    referenceNumber: transferNumber,
    notes: params.notes ?? `Transfer out to ${destWh.code}`,
    skipJournalPosting: true,
    idempotencyKey: `trf-out-${params.idempotencyKey}`,
  });

  const [transfer] = await db
    .insert(inventoryTransfers)
    .values({
      companyId: params.companyId,
      transferNumber,
      sourceWarehouseId: params.sourceWarehouseId,
      destinationWarehouseId: params.destinationWarehouseId,
      itemId: params.itemId,
      quantity: toFixedMoney4(params.quantity),
      transferDate: params.transferDate,
      status: "IN_TRANSIT",
      unitCost: outMovement.unitCost,
      totalValue: outMovement.totalCost,
      outMovementId: outMovement.id,
      notes: params.notes ?? null,
      initiatedByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.transfer_initiated",
    targetType: "inventory_transfer",
    targetId: transfer.id,
    metadata: { transferNumber, quantity: transfer.quantity, totalValue: transfer.totalValue },
  });

  return transfer;
}

export async function completeWarehouseTransfer(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  transferId: string;
  receiveDate?: string;
}) {
  const db = getDb();
  const [transfer] = await db
    .select()
    .from(inventoryTransfers)
    .where(
      and(
        eq(inventoryTransfers.id, params.transferId),
        eq(inventoryTransfers.companyId, params.companyId)
      )
    );
  if (!transfer) throw new NotFoundError("Warehouse transfer not found.");

  assertValidTransferTransition(transfer.status as InventoryTransferStatus, "COMPLETED");

  // Receive into destination warehouse at exact transferred unitCost (zero artificial profit)
  const inMovement = await recordStockReceipt({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    itemId: transfer.itemId,
    warehouseId: transfer.destinationWarehouseId,
    quantity: transfer.quantity,
    unitCost: transfer.unitCost,
    transactionDate: params.receiveDate ?? transfer.transferDate,
    movementType: "TRANSFER_IN",
    sourceType: "TRANSFER",
    sourceId: transfer.id,
    referenceNumber: transfer.transferNumber,
    notes: `Transfer receipt from ${transfer.transferNumber}`,
    skipJournalPosting: true,
    idempotencyKey: `trf-in-${transfer.id}`,
  });

  const [updated] = await db
    .update(inventoryTransfers)
    .set({
      status: "COMPLETED",
      inMovementId: inMovement.id,
      receivedByUserId: params.actorUserId,
      receivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(inventoryTransfers.id, transfer.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.transfer_completed",
    targetType: "inventory_transfer",
    targetId: updated.id,
    metadata: { transferNumber: updated.transferNumber, inMovementId: inMovement.id },
  });

  return updated;
}

export async function listStockCounts(companyId: string) {
  return getDb()
    .select()
    .from(inventoryCounts)
    .where(eq(inventoryCounts.companyId, companyId))
    .orderBy(desc(inventoryCounts.countDate), desc(inventoryCounts.createdAt));
}

export async function createStockCount(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  warehouseId: string;
  countDate: string;
  notes?: string | null;
  lines: Array<{ itemId: string; countedQuantity: string | number; notes?: string | null }>;
}) {
  if (!params.lines.length) {
    throw new ValidationError("Stock count must contain at least one item line.");
  }

  const db = getDb();
  const [wh] = await db
    .select()
    .from(inventoryWarehouses)
    .where(
      and(
        eq(inventoryWarehouses.id, params.warehouseId),
        eq(inventoryWarehouses.companyId, params.companyId)
      )
    );
  if (!wh) throw new NotFoundError("Warehouse not found in this company.");

  const countNumber = await allocateSequence(params.companyId, "count");

  const balances = await db
    .select()
    .from(inventoryStockBalances)
    .where(
      and(
        eq(inventoryStockBalances.companyId, params.companyId),
        eq(inventoryStockBalances.warehouseId, params.warehouseId)
      )
    );
  const balByItem = new Map(balances.map((b) => [b.itemId, b]));

  const items = await db
    .select()
    .from(inventoryItems)
    .where(eq(inventoryItems.companyId, params.companyId));
  const itemMap = new Map(items.map((i) => [i.id, i]));

  let totalVarianceVal = toDecimal(0);
  const preparedLines = params.lines.map((line) => {
    const item = itemMap.get(line.itemId);
    if (!item || item.itemType !== "INVENTORY") {
      throw new ValidationError(`Invalid or non-inventory item ID: ${line.itemId}`);
    }
    const counted = toDecimal(line.countedQuantity);
    if (counted.isNegative()) {
      throw new ValidationError(`Counted quantity cannot be negative for ${item.sku}.`);
    }
    const bal = balByItem.get(line.itemId);
    const sysQty = toDecimal(bal?.quantityOnHand ?? 0);
    const unitCost = toDecimal(
      bal && toDecimal(bal.averageUnitCost).gt(0) ? bal.averageUnitCost : item.defaultCost
    );
    const varianceQty = counted.minus(sysQty);
    const varianceVal = varianceQty.times(unitCost).toDecimalPlaces(4);
    totalVarianceVal = totalVarianceVal.plus(varianceVal);

    return {
      companyId: params.companyId,
      itemId: item.id,
      systemQuantity: toFixedMoney4(sysQty),
      countedQuantity: toFixedMoney4(counted),
      varianceQuantity: toFixedMoney4(varianceQty),
      unitCost: toFixedUnitCost8(unitCost),
      varianceValue: toFixedMoney4(varianceVal),
      notes: line.notes ?? null,
    };
  });

  return withTransaction(async (tx) => {
    const [count] = await tx
      .insert(inventoryCounts)
      .values({
        companyId: params.companyId,
        countNumber,
        warehouseId: params.warehouseId,
        countDate: params.countDate,
        status: "DRAFT",
        notes: params.notes ?? null,
        totalVarianceValue: toFixedMoney4(totalVarianceVal),
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .insert(inventoryCountLines)
      .values(preparedLines.map((l) => ({ ...l, countId: count.id })));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "inventory.count_created",
        targetType: "inventory_count",
        targetId: count.id,
        metadata: { countNumber, lineCount: preparedLines.length },
      },
      tx
    );

    return count;
  });
}

export async function transitionStockCount(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  countId: string;
  action: "submit" | "approve" | "reject" | "post";
}) {
  const db = getDb();
  const [count] = await db
    .select()
    .from(inventoryCounts)
    .where(and(eq(inventoryCounts.id, params.countId), eq(inventoryCounts.companyId, params.companyId)));
  if (!count) throw new NotFoundError("Stock count not found.");

  const targetStatus: InventoryCountStatus =
    params.action === "submit"
      ? "SUBMITTED"
      : params.action === "approve"
        ? "APPROVED"
        : params.action === "reject"
          ? "REJECTED"
          : "POSTED";

  assertValidCountTransition(count.status as InventoryCountStatus, targetStatus);

  if (params.action === "approve" && count.submittedByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: the submitter cannot approve their own stock count.");
  }

  if (params.action !== "post") {
    const [updated] = await db
      .update(inventoryCounts)
      .set({
        status: targetStatus,
        ...(params.action === "submit" ? { submittedByUserId: params.actorUserId } : {}),
        ...(params.action === "approve"
          ? { approvedByUserId: params.actorUserId, approvedAt: new Date() }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(inventoryCounts.id, count.id))
      .returning();
    return updated;
  }

  // Post variance adjustments for all non-zero lines
  const lines = await db
    .select()
    .from(inventoryCountLines)
    .where(eq(inventoryCountLines.countId, count.id));

  let lastJournalEntryId: string | null = null;
  for (const line of lines) {
    const variance = toDecimal(line.varianceQuantity);
    if (variance.isZero()) continue;

    const movement = variance.gt(0)
      ? await recordStockReceipt({
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          itemId: line.itemId,
          warehouseId: count.warehouseId,
          quantity: toFixedMoney4(variance),
          unitCost: line.unitCost,
          transactionDate: count.countDate,
          movementType: "ADJUSTMENT_INCREASE",
          sourceType: "STOCK_COUNT",
          sourceId: count.id,
          sourceLineId: line.id,
          referenceNumber: count.countNumber,
          notes: `Stock count surplus (${count.countNumber})`,
          idempotencyKey: `cnt-post-${count.id}-${line.id}`,
        })
      : await recordStockIssue({
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          itemId: line.itemId,
          warehouseId: count.warehouseId,
          quantity: toFixedMoney4(variance.abs()),
          transactionDate: count.countDate,
          movementType: "ADJUSTMENT_DECREASE",
          sourceType: "STOCK_COUNT",
          sourceId: count.id,
          sourceLineId: line.id,
          referenceNumber: count.countNumber,
          notes: `Stock count shortage (${count.countNumber})`,
          idempotencyKey: `cnt-post-${count.id}-${line.id}`,
        });

    if (movement.journalEntryId) lastJournalEntryId = movement.journalEntryId;
    await db
      .update(inventoryCountLines)
      .set({ adjustmentMovementId: movement.id })
      .where(eq(inventoryCountLines.id, line.id));
  }

  const [posted] = await db
    .update(inventoryCounts)
    .set({
      status: "POSTED",
      journalEntryId: lastJournalEntryId,
      postedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(inventoryCounts.id, count.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "inventory.count_posted",
    targetType: "inventory_count",
    targetId: posted.id,
    metadata: { countNumber: posted.countNumber, totalVarianceValue: posted.totalVarianceValue },
  });

  return posted;
}

export async function getStockCountDetail(params: { companyId: string; countId: string }) {
  const db = getDb();
  const [count] = await db
    .select()
    .from(inventoryCounts)
    .where(and(eq(inventoryCounts.id, params.countId), eq(inventoryCounts.companyId, params.companyId)));
  if (!count) throw new NotFoundError("Stock count not found.");

  const lines = await db
    .select({
      line: inventoryCountLines,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
    })
    .from(inventoryCountLines)
    .innerJoin(inventoryItems, eq(inventoryCountLines.itemId, inventoryItems.id))
    .where(eq(inventoryCountLines.countId, count.id))
    .orderBy(sql`${inventoryItems.sku} ASC`);

  return { count, lines };
}
