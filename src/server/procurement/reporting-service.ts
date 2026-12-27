import "server-only";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  goodsReceipts,
  inventoryWarehouses,
  purchaseOrders,
  purchaseRequisitions,
  supplierBills,
  threeWayMatches,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";

export async function getProcurementSummary(companyId: string) {
  const db = getDb();
  const [pos, reqs, matches, grns] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.companyId, companyId)),
    db.select().from(purchaseRequisitions).where(eq(purchaseRequisitions.companyId, companyId)),
    db.select().from(threeWayMatches).where(eq(threeWayMatches.companyId, companyId)),
    db.select().from(goodsReceipts).where(eq(goodsReceipts.companyId, companyId)),
  ]);

  let openCommitmentTotal = toDecimal(0);
  let totalOrderedValue = toDecimal(0);
  let totalReceivedValue = toDecimal(0);
  let totalBilledValue = toDecimal(0);

  const countsByStatus: Record<string, number> = {};
  for (const po of pos) {
    countsByStatus[po.status] = (countsByStatus[po.status] ?? 0) + 1;
    openCommitmentTotal = openCommitmentTotal.plus(toDecimal(po.openCommitmentAmount));
    if (po.status !== "CANCELLED" && po.status !== "REJECTED") {
      totalOrderedValue = totalOrderedValue.plus(toDecimal(po.totalAmount));
      totalReceivedValue = totalReceivedValue.plus(toDecimal(po.receivedValue));
      totalBilledValue = totalBilledValue.plus(toDecimal(po.billedValue));
    }
  }

  return {
    totalPos: pos.length,
    draftPos: countsByStatus.DRAFT ?? 0,
    pendingApprovals: countsByStatus.SUBMITTED ?? 0,
    issuedPos: countsByStatus.ISSUED ?? 0,
    partiallyReceivedPos: countsByStatus.PARTIALLY_RECEIVED ?? 0,
    receivedPos: countsByStatus.RECEIVED ?? 0,
    cancelledPos: countsByStatus.CANCELLED ?? 0,
    pendingRequisitions: reqs.filter((r) => r.status === "SUBMITTED").length,
    matchingExceptions: matches.filter(
      (m) => !m.withinTolerance && m.status !== "EXCEPTION_APPROVED"
    ).length,
    totalGrns: grns.length,
    openCommitmentTotal: toFixedMoney4(openCommitmentTotal),
    totalOrderedValue: toFixedMoney4(totalOrderedValue),
    totalReceivedValue: toFixedMoney4(totalReceivedValue),
    totalBilledValue: toFixedMoney4(totalBilledValue),
  };
}

export async function getOpenPurchaseOrdersReport(companyId: string) {
  const rows = await getDb()
    .select({
      po: purchaseOrders,
      supplierName: contacts.displayName,
    })
    .from(purchaseOrders)
    .innerJoin(contacts, eq(purchaseOrders.supplierId, contacts.id))
    .where(eq(purchaseOrders.companyId, companyId))
    .orderBy(desc(purchaseOrders.orderDate));

  return rows
    .filter((r) => ["APPROVED", "ISSUED", "PARTIALLY_RECEIVED"].includes(r.po.status))
    .map((r) => ({
      poId: r.po.id,
      poNumber: r.po.poNumber,
      revisionNumber: r.po.revisionNumber,
      supplierName: r.supplierName,
      orderDate: r.po.orderDate,
      expectedDeliveryDate: r.po.expectedDeliveryDate,
      status: r.po.status,
      billingStatus: r.po.billingStatus,
      totalAmount: r.po.totalAmount,
      receivedValue: r.po.receivedValue,
      billedValue: r.po.billedValue,
      openCommitmentAmount: r.po.openCommitmentAmount,
    }));
}

export async function getSupplierPerformanceReport(companyId: string) {
  const db = getDb();
  const [pos, grns, suppliers] = await Promise.all([
    db.select().from(purchaseOrders).where(eq(purchaseOrders.companyId, companyId)),
    db.select().from(goodsReceipts).where(eq(goodsReceipts.companyId, companyId)),
    db.select().from(contacts).where(eq(contacts.companyId, companyId)),
  ]);

  const supMap = new Map(suppliers.map((s) => [s.id, s.displayName]));
  const grnsByPo = new Map<string, typeof grns>();
  for (const g of grns) {
    if (g.status !== "POSTED") continue;
    const arr = grnsByPo.get(g.poId) ?? [];
    arr.push(g);
    grnsByPo.set(g.poId, arr);
  }

  const stats = new Map<
    string,
    { poCount: number; deliveredCount: number; onTimeCount: number; totalOrdered: ReturnType<typeof toDecimal> }
  >();

  for (const po of pos) {
    if (po.status === "CANCELLED" || po.status === "REJECTED") continue;
    const cur = stats.get(po.supplierId) ?? {
      poCount: 0,
      deliveredCount: 0,
      onTimeCount: 0,
      totalOrdered: toDecimal(0),
    };
    cur.poCount += 1;
    cur.totalOrdered = cur.totalOrdered.plus(toDecimal(po.totalAmount));

    const poGrns = grnsByPo.get(po.id) ?? [];
    if (poGrns.length > 0 && po.expectedDeliveryDate) {
      cur.deliveredCount += 1;
      const firstDate = poGrns[0].receiptDate;
      if (firstDate <= po.expectedDeliveryDate) cur.onTimeCount += 1;
    }
    stats.set(po.supplierId, cur);
  }

  return Array.from(stats.entries()).map(([supplierId, s]) => ({
    supplierId,
    supplierName: supMap.get(supplierId) ?? "Unknown Supplier",
    poCount: s.poCount,
    deliveredCount: s.deliveredCount,
    // Do not fabricate misleading scores when deliveredCount === 0
    onTimeDeliveryRate:
      s.deliveredCount > 0 ? ((s.onTimeCount / s.deliveredCount) * 100).toFixed(2) : null,
    totalOrderedValue: toFixedMoney4(s.totalOrdered),
  }));
}

export async function getGoodsReceiptsReport(companyId: string) {
  return getDb()
    .select({
      grn: goodsReceipts,
      poNumber: purchaseOrders.poNumber,
      supplierName: contacts.displayName,
      warehouseCode: inventoryWarehouses.code,
    })
    .from(goodsReceipts)
    .innerJoin(purchaseOrders, eq(goodsReceipts.poId, purchaseOrders.id))
    .innerJoin(contacts, eq(goodsReceipts.supplierId, contacts.id))
    .innerJoin(inventoryWarehouses, eq(goodsReceipts.warehouseId, inventoryWarehouses.id))
    .where(eq(goodsReceipts.companyId, companyId))
    .orderBy(desc(goodsReceipts.receiptDate), desc(goodsReceipts.createdAt));
}

export async function getMatchingExceptionsReport(companyId: string) {
  return getDb()
    .select({
      match: threeWayMatches,
      poNumber: purchaseOrders.poNumber,
      billNumber: supplierBills.billNumber,
      supplierName: contacts.displayName,
    })
    .from(threeWayMatches)
    .innerJoin(purchaseOrders, eq(threeWayMatches.poId, purchaseOrders.id))
    .innerJoin(supplierBills, eq(threeWayMatches.billId, supplierBills.id))
    .innerJoin(contacts, eq(purchaseOrders.supplierId, contacts.id))
    .where(eq(threeWayMatches.companyId, companyId))
    .orderBy(desc(threeWayMatches.createdAt));
}
