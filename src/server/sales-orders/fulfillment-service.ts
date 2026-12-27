import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  inventoryItems,
  inventoryStockBalances,
  inventoryWarehouses,
  pickListLines,
  pickLists,
  salesOrderInvoices,
  salesOrderLines,
  salesOrders,
  shipmentLines,
  shipmentPackages,
  shipments,
  stockReservations,
  type SalesOrderBillingStatus,
  type SalesOrderStatus,
  type ShipmentStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { recordStockIssue } from "@/server/inventory/ledger-service";
import { createInvoiceDraft } from "@/server/sales/invoices-service";
import { getOrInitSalesSettings } from "@/server/sales/settings-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidShipmentTransition,
  computeAvailableQuantity,
  computeReservableQuantity,
} from "./engine";
import { allocateSalesOrderNumber, getOrInitSalesOrderSettings } from "./orders-service";

/**
 * Concurrency-safe Stock Reservation (locks inventory_stock_balances FOR UPDATE).
 * Never creates artificial stock movements in inventory_movements.
 */
export async function reserveOrderStock(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  warehouseId: string;
  idempotencyKey: string;
  allowPartial?: boolean;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(stockReservations)
    .where(
      and(
        eq(stockReservations.companyId, params.companyId),
        eq(stockReservations.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return { reservations: [existingIdem], shortages: [] };

  const settings = await getOrInitSalesOrderSettings(params.companyId);
  const expiresAt = settings.reservationExpiryDays
    ? new Date(Date.now() + settings.reservationExpiryDays * 86_400_000)
    : null;

  return withTransaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
    if (!order) throw new NotFoundError("Sales order not found.");

    const lines = await tx
      .select()
      .from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, order.id));

    const createdReservations = [];
    const shortages: Array<{ orderLineId: string; description: string; shortageQty: string }> = [];

    for (const line of lines) {
      if (!line.inventoryItemId) continue;

      const [item] = await tx
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.id, line.inventoryItemId),
            eq(inventoryItems.companyId, params.companyId)
          )
        );
      if (!item || item.itemType !== "INVENTORY") continue;

      // Lock balance row FOR UPDATE to prevent concurrent double-reservation
      const [bal] = await tx
        .select()
        .from(inventoryStockBalances)
        .where(
          and(
            eq(inventoryStockBalances.companyId, params.companyId),
            eq(inventoryStockBalances.itemId, item.id),
            eq(inventoryStockBalances.warehouseId, params.warehouseId)
          )
        )
        .for("update");

      const available = bal
        ? computeAvailableQuantity(bal.quantityOnHand, bal.quantityReserved)
        : "0.0000";

      const calc = computeReservableQuantity({
        quantityOrdered: line.quantityOrdered,
        alreadyReserved: line.quantityReserved,
        alreadyShipped: line.quantityShipped,
        availableInWarehouse: available,
      });

      if (toDecimal(calc.shortageQty).gt(0)) {
        if (!params.allowPartial) {
          throw new ValidationError(
            `Insufficient available stock for ${item.sku}: available ${available}, shortage ${calc.shortageQty}.`
          );
        }
        shortages.push({
          orderLineId: line.id,
          description: line.description,
          shortageQty: calc.shortageQty,
        });
      }

      if (toDecimal(calc.reservableQty).gt(0) && bal) {
        const [res] = await tx
          .insert(stockReservations)
          .values({
            companyId: params.companyId,
            orderId: order.id,
            orderLineId: line.id,
            itemId: item.id,
            warehouseId: params.warehouseId,
            quantityReserved: calc.reservableQty,
            status: "ACTIVE",
            expiresAt,
            idempotencyKey: `${params.idempotencyKey}-${line.id}`,
            createdByUserId: params.actorUserId,
          })
          .returning();

        createdReservations.push(res);

        await tx
          .update(inventoryStockBalances)
          .set({
            quantityReserved: toFixedMoney4(
              toDecimal(bal.quantityReserved).plus(toDecimal(calc.reservableQty))
            ),
            updatedAt: new Date(),
          })
          .where(eq(inventoryStockBalances.id, bal.id));

        await tx
          .update(salesOrderLines)
          .set({
            quantityReserved: toFixedMoney4(
              toDecimal(line.quantityReserved).plus(toDecimal(calc.reservableQty))
            ),
          })
          .where(eq(salesOrderLines.id, line.id));
      }
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_order.stock_reserved",
        targetType: "sales_order",
        targetId: order.id,
        metadata: { reservationCount: createdReservations.length, shortageCount: shortages.length },
      },
      tx
    );

    return { reservations: createdReservations, shortages };
  });
}

export async function releaseOrderReservations(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const activeRes = await tx
      .select()
      .from(stockReservations)
      .where(
        and(
          eq(stockReservations.companyId, params.companyId),
          eq(stockReservations.orderId, params.orderId),
          inArray(stockReservations.status, ["ACTIVE", "PARTIALLY_CONSUMED"])
        )
      )
      .for("update");

    for (const r of activeRes) {
      const remaining = toDecimal(r.quantityReserved)
        .minus(toDecimal(r.quantityConsumed))
        .minus(toDecimal(r.quantityReleased));

      if (remaining.gt(0)) {
        const [bal] = await tx
          .select()
          .from(inventoryStockBalances)
          .where(
            and(
              eq(inventoryStockBalances.companyId, params.companyId),
              eq(inventoryStockBalances.itemId, r.itemId),
              eq(inventoryStockBalances.warehouseId, r.warehouseId)
            )
          )
          .for("update");

        if (bal) {
          const nextRes = toDecimal(bal.quantityReserved).minus(remaining);
          await tx
            .update(inventoryStockBalances)
            .set({
              quantityReserved: toFixedMoney4(nextRes.gt(0) ? nextRes : 0),
              updatedAt: new Date(),
            })
            .where(eq(inventoryStockBalances.id, bal.id));
        }

        const [line] = await tx
          .select()
          .from(salesOrderLines)
          .where(eq(salesOrderLines.id, r.orderLineId));
        if (line) {
          const nextLineRes = toDecimal(line.quantityReserved).minus(remaining);
          await tx
            .update(salesOrderLines)
            .set({ quantityReserved: toFixedMoney4(nextLineRes.gt(0) ? nextLineRes : 0) })
            .where(eq(salesOrderLines.id, line.id));
        }
      }

      await tx
        .update(stockReservations)
        .set({
          quantityReleased: toFixedMoney4(
            toDecimal(r.quantityReleased).plus(remaining.gt(0) ? remaining : 0)
          ),
          status: "RELEASED",
          releasedByUserId: params.actorUserId,
          releasedAt: new Date(),
          releaseReason: params.reason,
          updatedAt: new Date(),
        })
        .where(eq(stockReservations.id, r.id));
    }

    return { releasedCount: activeRes.length };
  });
}

export async function createPickList(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  warehouseId: string;
  notes?: string | null;
}) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!order) throw new NotFoundError("Sales order not found.");
  if (!["CONFIRMED", "PARTIALLY_FULFILLED"].includes(order.status)) {
    throw new ValidationError("Picking lists can only be generated for CONFIRMED or PARTIALLY_FULFILLED orders.");
  }

  const lines = await db
    .select()
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, order.id));
  const pickable = lines
    .map((l) => ({
      line: l,
      remaining: toDecimal(l.quantityOrdered).minus(toDecimal(l.quantityPicked)),
    }))
    .filter((x) => x.remaining.gt(0));

  if (!pickable.length) {
    throw new ConflictError("All lines on this sales order have already been picked.");
  }

  const pickNumber = await allocateSalesOrderNumber(params.companyId, "pick");

  return withTransaction(async (tx) => {
    const [pick] = await tx
      .insert(pickLists)
      .values({
        companyId: params.companyId,
        pickNumber,
        orderId: order.id,
        warehouseId: params.warehouseId,
        status: "OPEN",
        notes: params.notes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(pickListLines).values(
      pickable.map((x) => ({
        companyId: params.companyId,
        pickListId: pick.id,
        orderLineId: x.line.id,
        itemId: x.line.inventoryItemId,
        description: x.line.description,
        quantityToPick: toFixedMoney4(x.remaining),
      }))
    );

    return pick;
  });
}

export async function recordPickProgress(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  pickListId: string;
  lines: Array<{ pickListLineId: string; quantityPicked: string | number; shortageQuantity?: string | number }>;
}) {
  return withTransaction(async (tx) => {
    const [pick] = await tx
      .select()
      .from(pickLists)
      .where(and(eq(pickLists.id, params.pickListId), eq(pickLists.companyId, params.companyId)));
    if (!pick) throw new NotFoundError("Pick list not found.");

    for (const inputLine of params.lines) {
      const [pl] = await tx
        .select()
        .from(pickListLines)
        .where(
          and(eq(pickListLines.id, inputLine.pickListLineId), eq(pickListLines.pickListId, pick.id))
        );
      if (!pl) throw new ValidationError("Pick list line not found.");

      const picked = toDecimal(inputLine.quantityPicked);
      const shortage = toDecimal(inputLine.shortageQuantity ?? 0);
      if (picked.isNegative() || shortage.isNegative()) {
        throw new ValidationError("Picked and shortage quantities cannot be negative.");
      }
      if (picked.gt(toDecimal(pl.quantityToPick))) {
        throw new ValidationError("Cannot pick more than the assigned quantity to pick.");
      }

      const delta = picked.minus(toDecimal(pl.quantityPicked));
      await tx
        .update(pickListLines)
        .set({
          quantityPicked: toFixedMoney4(picked),
          shortageQuantity: toFixedMoney4(shortage),
        })
        .where(eq(pickListLines.id, pl.id));

      if (!delta.isZero()) {
        const [soLine] = await tx
          .select()
          .from(salesOrderLines)
          .where(eq(salesOrderLines.id, pl.orderLineId));
        if (soLine) {
          await tx
            .update(salesOrderLines)
            .set({
              quantityPicked: toFixedMoney4(toDecimal(soLine.quantityPicked).plus(delta)),
            })
            .where(eq(salesOrderLines.id, soLine.id));
        }
      }
    }

    const allLines = await tx
      .select()
      .from(pickListLines)
      .where(eq(pickListLines.pickListId, pick.id));
    const complete = allLines.every((l) =>
      toDecimal(l.quantityPicked).plus(toDecimal(l.shortageQuantity)).gte(toDecimal(l.quantityToPick))
    );

    const [updated] = await tx
      .update(pickLists)
      .set({
        status: complete ? "COMPLETED" : "IN_PROGRESS",
        ...(complete ? { completedAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(pickLists.id, pick.id))
      .returning();

    return updated;
  });
}

export async function createShipmentPackage(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  packageNumber: string;
  weightKg?: string | number | null;
  dimensionsText?: string | null;
  items: Array<{ orderLineId: string; quantity: string | number }>;
}) {
  return withTransaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
    if (!order) throw new NotFoundError("Sales order not found.");

    const soLines = await tx
      .select()
      .from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, order.id));
    const lineMap = new Map(soLines.map((l) => [l.id, l]));

    const packedItems: Array<{ orderLineId: string; description: string; quantity: string }> = [];
    for (const item of params.items) {
      const line = lineMap.get(item.orderLineId);
      if (!line) throw new ValidationError("Order line not found.");
      const qty = toDecimal(item.quantity);
      if (qty.lte(0)) throw new ValidationError("Packed quantity must be > 0.");
      const nextPacked = toDecimal(line.quantityPacked).plus(qty);
      if (nextPacked.gt(toDecimal(line.quantityOrdered))) {
        throw new ValidationError(`Packed quantity exceeds ordered quantity for "${line.description}".`);
      }

      await tx
        .update(salesOrderLines)
        .set({ quantityPacked: toFixedMoney4(nextPacked) })
        .where(eq(salesOrderLines.id, line.id));

      packedItems.push({
        orderLineId: line.id,
        description: line.description,
        quantity: toFixedMoney4(qty),
      });
    }

    const [pkg] = await tx
      .insert(shipmentPackages)
      .values({
        companyId: params.companyId,
        orderId: order.id,
        packageNumber: params.packageNumber.trim(),
        status: "PACKED",
        weightKg: params.weightKg !== undefined && params.weightKg !== null ? toFixedMoney4(params.weightKg) : null,
        dimensionsText: params.dimensionsText ?? null,
        items: packedItems,
        packedByUserId: params.actorUserId,
      })
      .returning();

    return pkg;
  });
}

/**
 * Dispatches physical shipment, consumes stock reservations, and posts SALES_ISSUE (COGS)
 * exclusively through Phase 13 recordStockIssue -> AccountingPostingService.
 */
export async function dispatchShipment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  warehouseId: string;
  shipmentDate: string;
  carrierName?: string | null;
  deliveryMethod?: string | null;
  trackingNumber?: string | null;
  idempotencyKey: string;
  lines: Array<{ orderLineId: string; quantityToShip: string | number }>;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(shipments)
    .where(
      and(
        eq(shipments.companyId, params.companyId),
        eq(shipments.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [order] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!order) throw new NotFoundError("Sales order not found.");
  if (!["CONFIRMED", "PARTIALLY_FULFILLED"].includes(order.status)) {
    throw new ValidationError("Shipments can only be dispatched for CONFIRMED or PARTIALLY_FULFILLED orders.");
  }

  const [wh] = await db
    .select()
    .from(inventoryWarehouses)
    .where(
      and(
        eq(inventoryWarehouses.id, params.warehouseId),
        eq(inventoryWarehouses.companyId, params.companyId)
      )
    );
  if (!wh || !wh.isActive) throw new ValidationError("Warehouse not found or inactive.");

  const soLines = await db
    .select()
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, order.id));
  const lineMap = new Map(soLines.map((l) => [l.id, l]));

  const shipmentNumber = await allocateSalesOrderNumber(params.companyId, "shipment");

  // Validate lines & dispatch physical stock through Phase 13 immutable stock ledger
  const preparedShipLines: Array<{
    orderLineId: string;
    inventoryItemId: string | null;
    description: string;
    quantityShipped: string;
    inventoryMovementId: string | null;
    newLineShipped: string;
  }> = [];

  for (const inputLine of params.lines) {
    const line = lineMap.get(inputLine.orderLineId);
    if (!line) throw new ValidationError(`Order line ${inputLine.orderLineId} does not belong to this order.`);

    const shipQty = toDecimal(inputLine.quantityToShip);
    if (shipQty.lte(0)) throw new ValidationError("Shipment quantity must be greater than zero.");

    const remainingFulfillable = toDecimal(line.quantityOrdered).minus(toDecimal(line.quantityShipped));
    if (shipQty.gt(remainingFulfillable)) {
      throw new ValidationError(
        `Cannot ship ${toFixedMoney4(shipQty)} for "${line.description}"; only ${toFixedMoney4(remainingFulfillable)} remaining.`
      );
    }

    let movementId: string | null = null;
    if (line.inventoryItemId) {
      const [invItem] = await db
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.id, line.inventoryItemId),
            eq(inventoryItems.companyId, params.companyId)
          )
        );
      if (invItem && invItem.itemType === "INVENTORY") {
        // Consume active reservations for this line BEFORE stock issue
        await withTransaction(async (tx) => {
          const activeRes = await tx
            .select()
            .from(stockReservations)
            .where(
              and(
                eq(stockReservations.companyId, params.companyId),
                eq(stockReservations.orderLineId, line.id),
                eq(stockReservations.warehouseId, params.warehouseId),
                inArray(stockReservations.status, ["ACTIVE", "PARTIALLY_CONSUMED"])
              )
            )
            .for("update");

          let toConsume = shipQty;
          let totalConsumed = toDecimal(0);
          for (const r of activeRes) {
            if (toConsume.lte(0)) break;
            const availRes = toDecimal(r.quantityReserved)
              .minus(toDecimal(r.quantityConsumed))
              .minus(toDecimal(r.quantityReleased));
            if (availRes.lte(0)) continue;
            const take = availRes.lt(toConsume) ? availRes : toConsume;
            const nextConsumed = toDecimal(r.quantityConsumed).plus(take);
            const fullyUsed = nextConsumed
              .plus(toDecimal(r.quantityReleased))
              .gte(toDecimal(r.quantityReserved));

            await tx
              .update(stockReservations)
              .set({
                quantityConsumed: toFixedMoney4(nextConsumed),
                status: fullyUsed ? "CONSUMED" : "PARTIALLY_CONSUMED",
                updatedAt: new Date(),
              })
              .where(eq(stockReservations.id, r.id));

            toConsume = toConsume.minus(take);
            totalConsumed = totalConsumed.plus(take);
          }

          if (totalConsumed.gt(0)) {
            const [bal] = await tx
              .select()
              .from(inventoryStockBalances)
              .where(
                and(
                  eq(inventoryStockBalances.companyId, params.companyId),
                  eq(inventoryStockBalances.itemId, invItem.id),
                  eq(inventoryStockBalances.warehouseId, params.warehouseId)
                )
              )
              .for("update");
            if (bal) {
              const nextBalRes = toDecimal(bal.quantityReserved).minus(totalConsumed);
              await tx
                .update(inventoryStockBalances)
                .set({
                  quantityReserved: toFixedMoney4(nextBalRes.gt(0) ? nextBalRes : 0),
                  updatedAt: new Date(),
                })
                .where(eq(inventoryStockBalances.id, bal.id));
            }
          }
        });

        // Post authoritative physical stock issue & COGS via Phase 13 ledger
        const mov = await recordStockIssue({
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          itemId: invItem.id,
          warehouseId: params.warehouseId,
          quantity: toFixedMoney4(shipQty),
          transactionDate: params.shipmentDate,
          movementType: "SALES_ISSUE",
          sourceType: "DIRECT_ISSUE",
          sourceId: order.id,
          sourceLineId: line.id,
          referenceNumber: shipmentNumber,
          notes: `Shipment ${shipmentNumber} for Sales Order ${order.orderNumber}`,
          idempotencyKey: `shp-mov-${params.idempotencyKey}-${line.id}`,
        });
        movementId = mov.id;
      }
    }

    preparedShipLines.push({
      orderLineId: line.id,
      inventoryItemId: line.inventoryItemId,
      description: line.description,
      quantityShipped: toFixedMoney4(shipQty),
      inventoryMovementId: movementId,
      newLineShipped: toFixedMoney4(toDecimal(line.quantityShipped).plus(shipQty)),
    });
  }

  return withTransaction(async (tx) => {
    const [shipment] = await tx
      .insert(shipments)
      .values({
        companyId: params.companyId,
        shipmentNumber,
        orderId: order.id,
        customerId: order.customerId,
        warehouseId: params.warehouseId,
        shipmentDate: params.shipmentDate,
        carrierName: params.carrierName ?? null,
        deliveryMethod: params.deliveryMethod ?? null,
        trackingNumber: params.trackingNumber ?? null,
        deliveryAddressSnapshot: order.deliveryAddressSnapshot,
        status: "DISPATCHED",
        dispatchedByUserId: params.actorUserId,
        idempotencyKey: params.idempotencyKey,
      })
      .returning();

    await tx.insert(shipmentLines).values(
      preparedShipLines.map((l) => ({
        companyId: params.companyId,
        shipmentId: shipment.id,
        orderLineId: l.orderLineId,
        inventoryItemId: l.inventoryItemId,
        description: l.description,
        quantityShipped: l.quantityShipped,
        inventoryMovementId: l.inventoryMovementId,
      }))
    );

    for (const l of preparedShipLines) {
      await tx
        .update(salesOrderLines)
        .set({ quantityShipped: l.newLineShipped })
        .where(eq(salesOrderLines.id, l.orderLineId));
    }

    const refreshed = await tx
      .select()
      .from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, order.id));
    const allFulfilled = refreshed.every((l) =>
      toDecimal(l.quantityShipped).gte(toDecimal(l.quantityOrdered))
    );
    const nextStatus: SalesOrderStatus = allFulfilled ? "FULFILLED" : "PARTIALLY_FULFILLED";

    await tx
      .update(salesOrders)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(salesOrders.id, order.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_order.shipment_dispatched",
        targetType: "shipment",
        targetId: shipment.id,
        metadata: { shipmentNumber, orderNumber: order.orderNumber, nextOrderStatus: nextStatus },
      },
      tx
    );

    return shipment;
  });
}

export async function updateShipmentStatus(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  shipmentId: string;
  status: "DELIVERED" | "FAILED" | "RETURNED";
  notes?: string | null;
}) {
  const db = getDb();
  const [shipment] = await db
    .select()
    .from(shipments)
    .where(and(eq(shipments.id, params.shipmentId), eq(shipments.companyId, params.companyId)));
  if (!shipment) throw new NotFoundError("Shipment not found.");

  assertValidShipmentTransition(shipment.status as ShipmentStatus, params.status);

  const [updated] = await db
    .update(shipments)
    .set({
      status: params.status,
      ...(params.status === "DELIVERED"
        ? { deliveredAt: new Date(), deliveryConfirmationNotes: params.notes ?? null }
        : { exceptionReason: params.notes ?? null }),
      updatedAt: new Date(),
    })
    .where(eq(shipments.id, shipment.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: `shipment.${params.status.toLowerCase()}`,
    targetType: "shipment",
    targetId: updated.id,
    metadata: { shipmentNumber: updated.shipmentNumber, notes: params.notes ?? null },
  });

  return updated;
}

/**
 * Generates a DRAFT Sales Invoice via Phase 7 createInvoiceDraft (no premature revenue recognition!).
 * Tracks quantityInvoiced and prevents duplicate invoicing.
 */
export async function generateInvoiceFromSalesOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  shipmentId?: string | null;
  issueDate: string;
  dueDate?: string;
}) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!order) throw new NotFoundError("Sales order not found.");

  if (!["CONFIRMED", "PARTIALLY_FULFILLED", "FULFILLED"].includes(order.status)) {
    throw new ValidationError("Invoices can only be generated from CONFIRMED, PARTIALLY_FULFILLED, or FULFILLED orders.");
  }

  const salesSettings = await getOrInitSalesSettings(params.companyId);
  const soLines = await db
    .select()
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, order.id));

  const linesToInvoice: Array<{
    soLineId: string;
    qty: string;
    unitPrice: string;
    description: string;
    unitCode: string;
    incomeAccountId: string;
    taxRatePercent: string;
  }> = [];

  for (const l of soLines) {
    const remainingToInvoice = toDecimal(l.quantityOrdered).minus(toDecimal(l.quantityInvoiced));
    if (remainingToInvoice.lte(0)) continue;

    const incomeAccId = l.incomeAccountId ?? salesSettings.defaultSalesAccountId;
    if (!incomeAccId) {
      throw new ValidationError(
        `Sales order line "${l.description}" has no income account and no default sales account is configured.`
      );
    }

    linesToInvoice.push({
      soLineId: l.id,
      qty: toFixedMoney4(remainingToInvoice),
      unitPrice: l.unitPrice,
      description: l.description,
      unitCode: l.unitCode,
      incomeAccountId: incomeAccId,
      taxRatePercent: l.taxRatePercent,
    });
  }

  if (!linesToInvoice.length) {
    throw new ConflictError("This sales order has already been fully invoiced.");
  }

  // Delegate to Phase 7 createInvoiceDraft (draft only — revenue recognized on invoice issuance!)
  const invoice = await createInvoiceDraft({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    customerId: order.customerId,
    issueDate: params.issueDate,
    dueDate: params.dueDate,
    referenceNumber: order.orderNumber,
    currencyCode: order.currencyCode,
    notes: order.customerNotes,
    lines: linesToInvoice.map((l) => ({
      description: l.description,
      quantity: l.qty,
      unit: l.unitCode,
      unitPrice: l.unitPrice,
      discountType: "NONE",
      discountValue: "0",
      taxRatePercent: l.taxRatePercent,
      incomeAccountId: l.incomeAccountId,
    })),
  });

  await withTransaction(async (tx) => {
    await tx.insert(salesOrderInvoices).values({
      companyId: params.companyId,
      orderId: order.id,
      shipmentId: params.shipmentId ?? null,
      invoiceId: invoice.id,
      invoicedAmount: invoice.total,
      createdByUserId: params.actorUserId,
    });

    for (const l of linesToInvoice) {
      const orig = soLines.find((x) => x.id === l.soLineId)!;
      await tx
        .update(salesOrderLines)
        .set({
          quantityInvoiced: toFixedMoney4(toDecimal(orig.quantityInvoiced).plus(toDecimal(l.qty))),
        })
        .where(eq(salesOrderLines.id, l.soLineId));
    }

    const refreshed = await tx
      .select()
      .from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, order.id));
    const fullyInvoiced = refreshed.every((l) =>
      toDecimal(l.quantityInvoiced).gte(toDecimal(l.quantityOrdered))
    );
    const billingStatus: SalesOrderBillingStatus = fullyInvoiced
      ? "FULLY_INVOICED"
      : "PARTIALLY_INVOICED";

    await tx
      .update(salesOrders)
      .set({
        billingStatus,
        ...(fullyInvoiced && order.status === "FULFILLED" ? { status: "INVOICED" } : {}),
        updatedAt: new Date(),
      })
      .where(eq(salesOrders.id, order.id));
  });

  return invoice;
}
