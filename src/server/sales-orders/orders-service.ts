import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  estimateLines,
  estimates,
  inventoryWarehouses,
  pickLists,
  salesOrderInvoices,
  salesOrderLines,
  salesOrders,
  salesOrderSettings,
  shipmentPackages,
  shipments,
  stockReservations,
  type SalesOrderStatus,
} from "@/lib/db/schema";
import { toDecimal } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertValidSalesOrderTransition, computeSalesOrderTotals } from "./engine";
import { releaseOrderReservations, reserveOrderStock } from "./fulfillment-service";

export async function getOrInitSalesOrderSettings(companyId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(salesOrderSettings)
    .where(eq(salesOrderSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await db
    .insert(salesOrderSettings)
    .values({ companyId })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [refetched] = await db
    .select()
    .from(salesOrderSettings)
    .where(eq(salesOrderSettings.companyId, companyId));
  return refetched;
}

export async function allocateSalesOrderNumber(
  companyId: string,
  kind: "order" | "pick" | "shipment"
): Promise<string> {
  await getOrInitSalesOrderSettings(companyId);
  return withTransaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(salesOrderSettings)
      .where(eq(salesOrderSettings.companyId, companyId))
      .for("update");

    if (kind === "order") {
      const num = `${settings.orderPrefix}${String(settings.nextOrderNumber).padStart(4, "0")}`;
      await tx
        .update(salesOrderSettings)
        .set({ nextOrderNumber: settings.nextOrderNumber + 1, updatedAt: new Date() })
        .where(eq(salesOrderSettings.id, settings.id));
      return num;
    }
    if (kind === "pick") {
      const num = `${settings.pickListPrefix}${String(settings.nextPickListNumber).padStart(4, "0")}`;
      await tx
        .update(salesOrderSettings)
        .set({ nextPickListNumber: settings.nextPickListNumber + 1, updatedAt: new Date() })
        .where(eq(salesOrderSettings.id, settings.id));
      return num;
    }
    const num = `${settings.shipmentPrefix}${String(settings.nextShipmentNumber).padStart(4, "0")}`;
    await tx
      .update(salesOrderSettings)
      .set({ nextShipmentNumber: settings.nextShipmentNumber + 1, updatedAt: new Date() })
      .where(eq(salesOrderSettings.id, settings.id));
    return num;
  });
}

export async function listSalesOrders(params: { companyId: string; status?: string }) {
  const rows = await getDb()
    .select({
      order: salesOrders,
      customerName: contacts.displayName,
    })
    .from(salesOrders)
    .innerJoin(contacts, eq(salesOrders.customerId, contacts.id))
    .where(eq(salesOrders.companyId, params.companyId))
    .orderBy(desc(salesOrders.orderDate), desc(salesOrders.createdAt));

  return params.status ? rows.filter((r) => r.order.status === params.status) : rows;
}

export async function getSalesOrderDetail(params: { companyId: string; orderId: string }) {
  const db = getDb();
  const [row] = await db
    .select({ order: salesOrders, customerName: contacts.displayName })
    .from(salesOrders)
    .innerJoin(contacts, eq(salesOrders.customerId, contacts.id))
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!row) throw new NotFoundError("Sales order not found.");

  const [lines, reservations, orderPicks, orderPackages, orderShipments, invoiceLinks] =
    await Promise.all([
      db
        .select()
        .from(salesOrderLines)
        .where(eq(salesOrderLines.orderId, params.orderId))
        .orderBy(asc(salesOrderLines.lineSequence)),
      db.select().from(stockReservations).where(eq(stockReservations.orderId, params.orderId)),
      db.select().from(pickLists).where(eq(pickLists.orderId, params.orderId)),
      db.select().from(shipmentPackages).where(eq(shipmentPackages.orderId, params.orderId)),
      db.select().from(shipments).where(eq(shipments.orderId, params.orderId)),
      db.select().from(salesOrderInvoices).where(eq(salesOrderInvoices.orderId, params.orderId)),
    ]);

  return {
    ...row,
    lines,
    reservations,
    pickLists: orderPicks,
    packages: orderPackages,
    shipments: orderShipments,
    invoiceLinks,
  };
}

export async function createSalesOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  customerId: string;
  estimateId?: string | null;
  warehouseId?: string | null;
  orderDate: string;
  requestedDeliveryDate?: string | null;
  expectedDeliveryDate?: string | null;
  currencyCode?: string;
  shippingCharge?: string | number;
  deliveryAddressSnapshot?: Record<string, unknown>;
  internalNotes?: string | null;
  customerNotes?: string | null;
  lines: Array<{
    inventoryItemId?: string | null;
    incomeAccountId?: string | null;
    description: string;
    quantityOrdered: string | number;
    unitCode?: string;
    unitPrice: string | number;
    discountAmount?: string | number;
    taxRatePercent?: string | number;
  }>;
}) {
  const db = getDb();
  const [customer] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, params.customerId), eq(contacts.companyId, params.companyId)));
  if (!customer || customer.status !== "ACTIVE") {
    throw new ValidationError("Customer not found or inactive in this company.");
  }

  if (params.warehouseId) {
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
  }

  const calc = computeSalesOrderTotals(params.lines, params.shippingCharge ?? 0);
  const orderNumber = await allocateSalesOrderNumber(params.companyId, "order");

  return withTransaction(async (tx) => {
    const [order] = await tx
      .insert(salesOrders)
      .values({
        companyId: params.companyId,
        orderNumber,
        amendmentNumber: 1,
        customerId: params.customerId,
        estimateId: params.estimateId ?? null,
        warehouseId: params.warehouseId ?? null,
        orderDate: params.orderDate,
        requestedDeliveryDate: params.requestedDeliveryDate ?? null,
        expectedDeliveryDate: params.expectedDeliveryDate ?? null,
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        subtotal: calc.subtotal,
        discountTotal: calc.discountTotal,
        taxTotal: calc.taxTotal,
        shippingCharge: calc.shippingCharge,
        totalAmount: calc.totalAmount,
        status: "DRAFT",
        billingStatus: "UNINVOICED",
        customerSnapshot: {
          displayName: customer.displayName,
          primaryEmail: customer.primaryEmail,
          taxId: customer.taxId,
        },
        deliveryAddressSnapshot: params.deliveryAddressSnapshot ?? {},
        internalNotes: params.internalNotes ?? null,
        customerNotes: params.customerNotes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(salesOrderLines).values(
      params.lines.map((l, idx) => ({
        companyId: params.companyId,
        orderId: order.id,
        lineSequence: idx + 1,
        inventoryItemId: l.inventoryItemId ?? null,
        incomeAccountId: l.incomeAccountId ?? null,
        description: l.description.trim(),
        quantityOrdered: calc.lines[idx].quantityOrdered,
        unitCode: (l.unitCode ?? "PCS").trim().toUpperCase(),
        unitPrice: calc.lines[idx].unitPrice,
        discountAmount: calc.lines[idx].discountAmount,
        taxRatePercent: calc.lines[idx].taxRatePercent,
        taxAmount: calc.lines[idx].taxAmount,
        lineTotal: calc.lines[idx].lineTotal,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_order.created",
        targetType: "sales_order",
        targetId: order.id,
        metadata: { orderNumber: order.orderNumber, totalAmount: order.totalAmount },
      },
      tx
    );

    return order;
  });
}

export async function convertEstimateToSalesOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  estimateId: string;
  warehouseId?: string | null;
  orderDate: string;
}) {
  const db = getDb();
  const [estimate] = await db
    .select()
    .from(estimates)
    .where(and(eq(estimates.id, params.estimateId), eq(estimates.companyId, params.companyId)));
  if (!estimate) throw new NotFoundError("Estimate not found.");
  if (estimate.status !== "ACCEPTED") {
    throw new ValidationError("Only ACCEPTED estimates can be converted into a Sales Order.");
  }

  const [existingSo] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.companyId, params.companyId), eq(salesOrders.estimateId, estimate.id)));
  if (existingSo) {
    throw new ConflictError(`Estimate has already been converted to Sales Order ${existingSo.orderNumber}.`);
  }

  const estLines = await db
    .select()
    .from(estimateLines)
    .where(eq(estimateLines.estimateId, estimate.id))
    .orderBy(asc(estimateLines.lineSequence));

  return createSalesOrder({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    customerId: estimate.customerId,
    estimateId: estimate.id,
    warehouseId: params.warehouseId ?? null,
    orderDate: params.orderDate,
    currencyCode: estimate.currencyCode,
    customerNotes: estimate.notes,
    lines: estLines.map((l) => ({
      incomeAccountId: l.incomeAccountId,
      description: l.description,
      quantityOrdered: l.quantity,
      unitCode: l.unit ?? "PCS",
      unitPrice: l.unitPrice,
      taxRatePercent: l.taxRatePercent,
    })),
  });
}

export async function transitionSalesOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  action: "submit" | "approve" | "reject" | "confirm" | "cancel" | "close";
  reason?: string | null;
}) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!order) throw new NotFoundError("Sales order not found.");

  const target: SalesOrderStatus =
    params.action === "submit"
      ? "SUBMITTED"
      : params.action === "approve"
        ? "APPROVED"
        : params.action === "reject"
          ? "REJECTED"
          : params.action === "confirm"
            ? "CONFIRMED"
            : params.action === "cancel"
              ? "CANCELLED"
              : "CLOSED";

  assertValidSalesOrderTransition(order.status as SalesOrderStatus, target);

  const settings = await getOrInitSalesOrderSettings(params.companyId);

  if (
    params.action === "approve" &&
    !settings.allowSelfApproval &&
    (order.submittedByUserId === params.actorUserId || order.createdByUserId === params.actorUserId)
  ) {
    throw new ConflictError("Separation of duties: creator/submitter cannot approve their own Sales Order.");
  }

  if (params.action === "cancel") {
    const lines = await db
      .select()
      .from(salesOrderLines)
      .where(eq(salesOrderLines.orderId, order.id));
    const hasShipped = lines.some((l) => toDecimal(l.quantityShipped).gt(0));
    if (hasShipped) {
      throw new ConflictError(
        "Cannot cancel a sales order that has already shipped quantities. Use a customer return/credit note workflow."
      );
    }
    // Release any active stock reservations atomically
    await releaseOrderReservations({
      organizationId: params.organizationId,
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      orderId: order.id,
      reason: params.reason ?? "Sales order cancelled",
    });
  }

  const [updated] = await db
    .update(salesOrders)
    .set({
      status: target,
      ...(params.action === "submit" ? { submittedByUserId: params.actorUserId } : {}),
      ...(params.action === "approve"
        ? { approvedByUserId: params.actorUserId, approvedAt: new Date() }
        : {}),
      ...(params.action === "confirm"
        ? { confirmedByUserId: params.actorUserId, confirmedAt: new Date() }
        : {}),
      ...(params.action === "reject" ? { rejectionReason: params.reason ?? "Rejected" } : {}),
      updatedAt: new Date(),
    })
    .where(eq(salesOrders.id, order.id))
    .returning();

  // Auto-reserve available stock when confirmed if configured & warehouse is assigned
  if (params.action === "confirm" && settings.autoReserveOnConfirm && order.warehouseId) {
    await reserveOrderStock({
      organizationId: params.organizationId,
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      orderId: order.id,
      warehouseId: order.warehouseId,
      idempotencyKey: `auto-res-${order.id}`,
      allowPartial: true,
    });
  }

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: `sales_order.${params.action}`,
    targetType: "sales_order",
    targetId: updated.id,
    metadata: { orderNumber: updated.orderNumber, status: target },
  });

  return updated;
}

export async function amendSalesOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  orderId: string;
  amendmentReason: string;
}) {
  if (params.amendmentReason.trim().length < 5) {
    throw new ValidationError("Amendment reason must be at least 5 characters.");
  }
  const db = getDb();
  const [original] = await db
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, params.orderId), eq(salesOrders.companyId, params.companyId)));
  if (!original) throw new NotFoundError("Sales order not found.");

  if (!["APPROVED", "CONFIRMED", "PARTIALLY_FULFILLED"].includes(original.status)) {
    throw new ConflictError("Only APPROVED, CONFIRMED, or PARTIALLY_FULFILLED orders can be amended.");
  }

  const origLines = await db
    .select()
    .from(salesOrderLines)
    .where(eq(salesOrderLines.orderId, original.id))
    .orderBy(asc(salesOrderLines.lineSequence));

  return withTransaction(async (tx) => {
    const [amended] = await tx
      .insert(salesOrders)
      .values({
        companyId: original.companyId,
        orderNumber: original.orderNumber,
        amendmentNumber: original.amendmentNumber + 1,
        parentOrderId: original.id,
        amendmentReason: params.amendmentReason.trim(),
        customerId: original.customerId,
        estimateId: original.estimateId,
        warehouseId: original.warehouseId,
        orderDate: original.orderDate,
        requestedDeliveryDate: original.requestedDeliveryDate,
        expectedDeliveryDate: original.expectedDeliveryDate,
        currencyCode: original.currencyCode,
        subtotal: original.subtotal,
        discountTotal: original.discountTotal,
        taxTotal: original.taxTotal,
        shippingCharge: original.shippingCharge,
        totalAmount: original.totalAmount,
        status: "DRAFT",
        billingStatus: original.billingStatus,
        customerSnapshot: original.customerSnapshot,
        deliveryAddressSnapshot: original.deliveryAddressSnapshot,
        internalNotes: original.internalNotes,
        customerNotes: original.customerNotes,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(salesOrderLines).values(
      origLines.map((l) => ({
        companyId: original.companyId,
        orderId: amended.id,
        lineSequence: l.lineSequence,
        inventoryItemId: l.inventoryItemId,
        incomeAccountId: l.incomeAccountId,
        description: l.description,
        quantityOrdered: l.quantityOrdered,
        unitCode: l.unitCode,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        taxRatePercent: l.taxRatePercent,
        taxAmount: l.taxAmount,
        lineTotal: l.lineTotal,
        quantityShipped: l.quantityShipped,
        quantityInvoiced: l.quantityInvoiced,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_order.amended",
        targetType: "sales_order",
        targetId: amended.id,
        metadata: {
          orderNumber: amended.orderNumber,
          amendmentNumber: amended.amendmentNumber,
          parentOrderId: original.id,
          reason: params.amendmentReason.trim(),
        },
      },
      tx
    );

    return amended;
  });
}
