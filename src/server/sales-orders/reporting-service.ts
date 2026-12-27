import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  inventoryItems,
  inventoryWarehouses,
  pickLists,
  salesOrderInvoices,
  salesOrders,
  shipments,
  stockReservations,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";

export async function getSalesOrderSummary(companyId: string) {
  const db = getDb();
  const [orders, reservations, picks, allShipments, invoiceLinks] = await Promise.all([
    db.select().from(salesOrders).where(eq(salesOrders.companyId, companyId)),
    db.select().from(stockReservations).where(eq(stockReservations.companyId, companyId)),
    db.select().from(pickLists).where(eq(pickLists.companyId, companyId)),
    db.select().from(shipments).where(eq(shipments.companyId, companyId)),
    db.select().from(salesOrderInvoices).where(eq(salesOrderInvoices.companyId, companyId)),
  ]);

  let totalOrderValue = toDecimal(0);
  let totalInvoicedValue = toDecimal(0);
  const byStatus: Record<string, number> = {};

  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
    if (o.status !== "CANCELLED" && o.status !== "REJECTED") {
      totalOrderValue = totalOrderValue.plus(toDecimal(o.totalAmount));
    }
  }
  for (const inv of invoiceLinks) {
    totalInvoicedValue = totalInvoicedValue.plus(toDecimal(inv.invoicedAmount));
  }

  const uninvoicedDelivered = orders.filter(
    (o) =>
      (o.status === "FULFILLED" || o.status === "PARTIALLY_FULFILLED") &&
      o.billingStatus !== "FULLY_INVOICED"
  ).length;

  return {
    totalOrders: orders.length,
    draftOrders: byStatus.DRAFT ?? 0,
    awaitingApproval: byStatus.SUBMITTED ?? 0,
    confirmedOrders: byStatus.CONFIRMED ?? 0,
    partiallyFulfilled: byStatus.PARTIALLY_FULFILLED ?? 0,
    fulfilledOrders: byStatus.FULFILLED ?? 0,
    invoicedOrders: byStatus.INVOICED ?? 0,
    uninvoicedDelivered,
    activeReservations: reservations.filter((r) => r.status === "ACTIVE" || r.status === "PARTIALLY_CONSUMED").length,
    openPickLists: picks.filter((p) => p.status === "OPEN" || p.status === "IN_PROGRESS").length,
    dispatchedShipments: allShipments.filter((s) => s.status === "DISPATCHED").length,
    deliveredShipments: allShipments.filter((s) => s.status === "DELIVERED").length,
    totalOrderValue: toFixedMoney4(totalOrderValue),
    totalInvoicedValue: toFixedMoney4(totalInvoicedValue),
    uninvoicedOrderValue: toFixedMoney4(
      totalOrderValue.minus(totalInvoicedValue).gt(0)
        ? totalOrderValue.minus(totalInvoicedValue)
        : 0
    ),
  };
}

export async function getActiveReservationsReport(companyId: string) {
  return getDb()
    .select({
      reservation: stockReservations,
      orderNumber: salesOrders.orderNumber,
      sku: inventoryItems.sku,
      itemName: inventoryItems.name,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(stockReservations)
    .innerJoin(salesOrders, eq(stockReservations.orderId, salesOrders.id))
    .innerJoin(inventoryItems, eq(stockReservations.itemId, inventoryItems.id))
    .innerJoin(inventoryWarehouses, eq(stockReservations.warehouseId, inventoryWarehouses.id))
    .where(eq(stockReservations.companyId, companyId))
    .orderBy(desc(stockReservations.createdAt));
}

export async function getShipmentsReport(companyId: string) {
  return getDb()
    .select({
      shipment: shipments,
      orderNumber: salesOrders.orderNumber,
      customerName: contacts.displayName,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(shipments)
    .innerJoin(salesOrders, eq(shipments.orderId, salesOrders.id))
    .innerJoin(contacts, eq(shipments.customerId, contacts.id))
    .innerJoin(inventoryWarehouses, eq(shipments.warehouseId, inventoryWarehouses.id))
    .where(eq(shipments.companyId, companyId))
    .orderBy(desc(shipments.shipmentDate), desc(shipments.createdAt));
}
