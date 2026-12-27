import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  goodsReceiptLines,
  goodsReceipts,
  inventoryItems,
  inventoryWarehouses,
  purchaseOrderApprovals,
  purchaseOrderLines,
  purchaseOrders,
  purchaseRequisitionLines,
  purchaseRequisitions,
  supplierBills,
  threeWayMatches,
  type PoStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { evaluateBudgetControlForLines } from "@/server/budgets/control-service";
import { recordStockReceipt, reverseStockMovement } from "@/server/inventory/ledger-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidPoTransition,
  computeOpenCommitment,
  computePoTotals,
  evaluateThreeWayMatch,
} from "./engine";
import {
  allocateProcurementNumber,
  getOrInitProcurementSettings,
} from "./requisitions-quotations-service";

export async function listPurchaseOrders(params: { companyId: string; status?: string }) {
  const rows = await getDb()
    .select({
      po: purchaseOrders,
      supplierName: contacts.displayName,
    })
    .from(purchaseOrders)
    .innerJoin(contacts, eq(purchaseOrders.supplierId, contacts.id))
    .where(eq(purchaseOrders.companyId, params.companyId))
    .orderBy(desc(purchaseOrders.orderDate), desc(purchaseOrders.createdAt));

  return params.status ? rows.filter((r) => r.po.status === params.status) : rows;
}

export async function getPurchaseOrderDetail(params: { companyId: string; poId: string }) {
  const db = getDb();
  const [row] = await db
    .select({ po: purchaseOrders, supplierName: contacts.displayName })
    .from(purchaseOrders)
    .innerJoin(contacts, eq(purchaseOrders.supplierId, contacts.id))
    .where(and(eq(purchaseOrders.id, params.poId), eq(purchaseOrders.companyId, params.companyId)));
  if (!row) throw new NotFoundError("Purchase order not found.");

  const [lines, approvals, receipts, matches] = await Promise.all([
    db.select().from(purchaseOrderLines).where(eq(purchaseOrderLines.poId, params.poId)),
    db.select().from(purchaseOrderApprovals).where(eq(purchaseOrderApprovals.poId, params.poId)),
    db.select().from(goodsReceipts).where(eq(goodsReceipts.poId, params.poId)),
    db.select().from(threeWayMatches).where(eq(threeWayMatches.poId, params.poId)),
  ]);

  return { ...row, lines, approvals, receipts, matches };
}

export async function createPurchaseOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  supplierId: string;
  requisitionId?: string | null;
  quotationId?: string | null;
  warehouseId?: string | null;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  currencyCode?: string;
  paymentTermsDays?: number;
  shippingCharge?: string | number;
  notes?: string | null;
  terms?: string | null;
  lines: Array<{
    inventoryItemId?: string | null;
    accountId?: string | null;
    description: string;
    quantityOrdered: string | number;
    unitCode?: string;
    unitPrice: string | number;
    discountAmount?: string | number;
    taxRatePercent?: string | number;
  }>;
}) {
  const db = getDb();
  const [supplier] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, params.supplierId), eq(contacts.companyId, params.companyId)));
  if (!supplier || supplier.status !== "ACTIVE") {
    throw new ValidationError("Supplier not found or inactive in this company.");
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

  if (params.requisitionId) {
    const [req] = await db
      .select()
      .from(purchaseRequisitions)
      .where(
        and(
          eq(purchaseRequisitions.id, params.requisitionId),
          eq(purchaseRequisitions.companyId, params.companyId)
        )
      );
    if (!req) throw new NotFoundError("Referenced requisition not found.");
    if (req.status === "CONVERTED" || req.convertedPoId) {
      throw new ConflictError("Requisition has already been converted to a Purchase Order.");
    }
    if (req.status !== "APPROVED") {
      throw new ValidationError("Only APPROVED requisitions can be converted to a Purchase Order.");
    }
  }

  const calc = computePoTotals(params.lines, params.shippingCharge ?? 0);
  const poNumber = await allocateProcurementNumber(params.companyId, "po");

  return withTransaction(async (tx) => {
    const [po] = await tx
      .insert(purchaseOrders)
      .values({
        companyId: params.companyId,
        poNumber,
        revisionNumber: 1,
        supplierId: params.supplierId,
        requisitionId: params.requisitionId ?? null,
        quotationId: params.quotationId ?? null,
        warehouseId: params.warehouseId ?? null,
        orderDate: params.orderDate,
        expectedDeliveryDate: params.expectedDeliveryDate ?? null,
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        paymentTermsDays: params.paymentTermsDays ?? 30,
        subtotal: calc.subtotal,
        discountTotal: calc.discountTotal,
        taxTotal: calc.taxTotal,
        shippingCharge: calc.shippingCharge,
        totalAmount: calc.totalAmount,
        openCommitmentAmount: "0.0000", // DRAFT carries zero approved commitment
        status: "DRAFT",
        billingStatus: "UNBILLED",
        notes: params.notes ?? null,
        terms: params.terms ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(purchaseOrderLines).values(
      params.lines.map((l, idx) => ({
        companyId: params.companyId,
        poId: po.id,
        lineSequence: idx + 1,
        inventoryItemId: l.inventoryItemId ?? null,
        accountId: l.accountId ?? null,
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

    if (params.requisitionId) {
      await tx
        .update(purchaseRequisitions)
        .set({ status: "CONVERTED", convertedPoId: po.id, updatedAt: new Date() })
        .where(eq(purchaseRequisitions.id, params.requisitionId));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "procurement.po_created",
        targetType: "purchase_order",
        targetId: po.id,
        metadata: { poNumber: po.poNumber, totalAmount: po.totalAmount },
      },
      tx
    );

    return po;
  });
}

export async function convertRequisitionToPo(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  requisitionId: string;
  supplierId: string;
  warehouseId?: string | null;
  orderDate: string;
}) {
  const db = getDb();
  const [req] = await db
    .select()
    .from(purchaseRequisitions)
    .where(
      and(
        eq(purchaseRequisitions.id, params.requisitionId),
        eq(purchaseRequisitions.companyId, params.companyId)
      )
    );
  if (!req) throw new NotFoundError("Purchase requisition not found.");

  const reqLines = await db
    .select()
    .from(purchaseRequisitionLines)
    .where(eq(purchaseRequisitionLines.requisitionId, req.id));

  return createPurchaseOrder({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    supplierId: params.supplierId,
    requisitionId: req.id,
    warehouseId: params.warehouseId ?? null,
    orderDate: params.orderDate,
    expectedDeliveryDate: req.requiredDate,
    currencyCode: req.currencyCode,
    notes: req.notes,
    lines: reqLines.map((l) => ({
      inventoryItemId: l.inventoryItemId,
      accountId: l.expenseAccountId,
      description: l.description,
      quantityOrdered: l.quantity,
      unitCode: l.unitCode,
      unitPrice: l.estimatedUnitCost,
    })),
  });
}

export async function transitionPurchaseOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  poId: string;
  action: "submit" | "approve" | "reject" | "issue" | "cancel" | "close";
  comments?: string | null;
  hasElevatedApprovalPermission?: boolean;
}) {
  const db = getDb();
  const [po] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, params.poId), eq(purchaseOrders.companyId, params.companyId)));
  if (!po) throw new NotFoundError("Purchase order not found.");

  const target: PoStatus =
    params.action === "submit"
      ? "SUBMITTED"
      : params.action === "approve"
        ? "APPROVED"
        : params.action === "reject"
          ? "REJECTED"
          : params.action === "issue"
            ? "ISSUED"
            : params.action === "cancel"
              ? "CANCELLED"
              : "CLOSED";

  assertValidPoTransition(po.status as PoStatus, target);

  const settings = await getOrInitProcurementSettings(params.companyId);

  if (params.action === "approve") {
    if (!settings.allowSelfApproval && (po.submittedByUserId === params.actorUserId || po.createdByUserId === params.actorUserId)) {
      throw new ConflictError("Separation of duties: creator/submitter cannot approve their own Purchase Order.");
    }
    if (
      toDecimal(po.totalAmount).gte(toDecimal(settings.elevatedApprovalThreshold)) &&
      !params.hasElevatedApprovalPermission
    ) {
      throw new ConflictError(
        `PO total (${po.totalAmount}) meets/exceeds elevated approval threshold (${settings.elevatedApprovalThreshold}). Elevated approval permission required.`
      );
    }

    // Phase 12 Budget Commitment Exposure Check on EXPENSE accounts only (not Inventory ASSET accounts)
    if (settings.enforceBudgetCommitments) {
      const poLines = await db
        .select()
        .from(purchaseOrderLines)
        .where(eq(purchaseOrderLines.poId, po.id));
      const expenseAccountIds = poLines.map((l) => l.accountId).filter((id): id is string => Boolean(id));
      if (expenseAccountIds.length > 0) {
        const accRows = await db
          .select()
          .from(accounts)
          .where(eq(accounts.companyId, params.companyId));
        const expenseSet = new Set(accRows.filter((a) => a.category === "EXPENSE").map((a) => a.id));
        const budgetLinesToCheck = poLines
          .filter((l) => l.accountId && expenseSet.has(l.accountId))
          .map((l) => ({ accountId: l.accountId!, amount: l.lineTotal }));

        if (budgetLinesToCheck.length > 0) {
          const check = await evaluateBudgetControlForLines({
            companyId: params.companyId,
            transactionDate: po.orderDate,
            lines: budgetLinesToCheck,
          });
          if (check.hasBlockingBreach) {
            const v = check.findings.find((f) => f.blocked) ?? check.findings[0];
            throw new ValidationError(
              `Budget control BLOCKING breach on expense account ${v.accountCode} (${v.periodKey}): projected utilization ${v.projectedUtilizationPercent ?? "N/A"}%.`
            );
          }
        }
      }
    }
  }

  const nextCommitment = computeOpenCommitment({
    poTotalAmount: po.totalAmount,
    billedValue: po.billedValue,
    status: target,
  });

  return withTransaction(async (tx) => {
    const [updated] = await tx
      .update(purchaseOrders)
      .set({
        status: target,
        openCommitmentAmount: nextCommitment,
        ...(params.action === "submit" ? { submittedByUserId: params.actorUserId } : {}),
        ...(params.action === "approve"
          ? { approvedByUserId: params.actorUserId, approvedAt: new Date() }
          : {}),
        ...(params.action === "issue"
          ? { issuedByUserId: params.actorUserId, issuedAt: new Date() }
          : {}),
        ...(params.action === "reject" ? { rejectionReason: params.comments ?? "Rejected" } : {}),
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, po.id))
      .returning();

    if (params.action === "approve" || params.action === "reject") {
      await tx.insert(purchaseOrderApprovals).values({
        companyId: params.companyId,
        poId: po.id,
        stepNumber: 1,
        decision: params.action === "approve" ? "APPROVED" : "REJECTED",
        actorUserId: params.actorUserId,
        comments: params.comments ?? null,
      });
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: `procurement.po_${params.action}`,
        targetType: "purchase_order",
        targetId: updated.id,
        metadata: { poNumber: updated.poNumber, status: target, openCommitmentAmount: nextCommitment },
      },
      tx
    );

    return updated;
  });
}

export async function revisePurchaseOrder(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  poId: string;
  revisionReason: string;
}) {
  if (params.revisionReason.trim().length < 5) {
    throw new ValidationError("Revision reason must be at least 5 characters.");
  }
  const db = getDb();
  const [original] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, params.poId), eq(purchaseOrders.companyId, params.companyId)));
  if (!original) throw new NotFoundError("Purchase order not found.");

  if (!["APPROVED", "ISSUED", "PARTIALLY_RECEIVED"].includes(original.status)) {
    throw new ConflictError("Only APPROVED, ISSUED, or PARTIALLY_RECEIVED POs can be revised.");
  }

  const origLines = await db
    .select()
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.poId, original.id));

  return withTransaction(async (tx) => {
    const [revised] = await tx
      .insert(purchaseOrders)
      .values({
        companyId: original.companyId,
        poNumber: original.poNumber,
        revisionNumber: original.revisionNumber + 1,
        parentPoId: original.id,
        revisionReason: params.revisionReason.trim(),
        supplierId: original.supplierId,
        requisitionId: original.requisitionId,
        quotationId: original.quotationId,
        warehouseId: original.warehouseId,
        orderDate: original.orderDate,
        expectedDeliveryDate: original.expectedDeliveryDate,
        currencyCode: original.currencyCode,
        paymentTermsDays: original.paymentTermsDays,
        subtotal: original.subtotal,
        discountTotal: original.discountTotal,
        taxTotal: original.taxTotal,
        shippingCharge: original.shippingCharge,
        totalAmount: original.totalAmount,
        receivedValue: original.receivedValue,
        billedValue: original.billedValue,
        openCommitmentAmount: "0.0000", // Requires re-approval
        status: "DRAFT",
        billingStatus: original.billingStatus,
        notes: original.notes,
        terms: original.terms,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(purchaseOrderLines).values(
      origLines.map((l) => ({
        companyId: original.companyId,
        poId: revised.id,
        lineSequence: l.lineSequence,
        inventoryItemId: l.inventoryItemId,
        accountId: l.accountId,
        description: l.description,
        quantityOrdered: l.quantityOrdered,
        unitCode: l.unitCode,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount,
        taxRatePercent: l.taxRatePercent,
        taxAmount: l.taxAmount,
        lineTotal: l.lineTotal,
        quantityReceived: l.quantityReceived,
        quantityBilled: l.quantityBilled,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "procurement.po_revised",
        targetType: "purchase_order",
        targetId: revised.id,
        metadata: {
          poNumber: revised.poNumber,
          revisionNumber: revised.revisionNumber,
          parentPoId: original.id,
          reason: params.revisionReason.trim(),
        },
      },
      tx
    );

    return revised;
  });
}

export async function postGoodsReceipt(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  poId: string;
  warehouseId: string;
  receiptDate: string;
  deliveryNoteReference?: string | null;
  notes?: string | null;
  idempotencyKey: string;
  lines: Array<{
    poLineId: string;
    quantityAccepted: string | number;
    quantityRejected?: string | number;
    notes?: string | null;
  }>;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(goodsReceipts)
    .where(
      and(
        eq(goodsReceipts.companyId, params.companyId),
        eq(goodsReceipts.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [po] = await db
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.id, params.poId), eq(purchaseOrders.companyId, params.companyId)));
  if (!po) throw new NotFoundError("Purchase order not found.");
  if (!["ISSUED", "PARTIALLY_RECEIVED"].includes(po.status)) {
    throw new ValidationError("Goods receipt can only be posted against an ISSUED or PARTIALLY_RECEIVED PO.");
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

  const settings = await getOrInitProcurementSettings(params.companyId);
  const poLines = await db
    .select()
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.poId, po.id));
  const poLineMap = new Map(poLines.map((l) => [l.id, l]));

  const grnNumber = await allocateProcurementNumber(params.companyId, "grn");

  // Validate lines & compute accepted inventory movements via Phase 13 immutable stock ledger
  let totalReceiptVal = toDecimal(0);
  const lineInserts: Array<{
    poLineId: string;
    inventoryItemId: string | null;
    description: string;
    quantityReceived: string;
    quantityAccepted: string;
    quantityRejected: string;
    unitCost: string;
    totalValue: string;
    inventoryMovementId: string | null;
    notes: string | null;
    newPoQtyReceived: string;
  }> = [];

  for (const inputLine of params.lines) {
    const poLine = poLineMap.get(inputLine.poLineId);
    if (!poLine) throw new ValidationError(`PO line ${inputLine.poLineId} does not belong to this PO.`);

    const accepted = toDecimal(inputLine.quantityAccepted);
    const rejected = toDecimal(inputLine.quantityRejected ?? 0);
    if (accepted.isNegative() || rejected.isNegative() || accepted.plus(rejected).lte(0)) {
      throw new ValidationError("Received quantities must be non-negative and total > 0.");
    }

    const prevReceived = toDecimal(poLine.quantityReceived);
    const ordered = toDecimal(poLine.quantityOrdered);
    const nextReceived = prevReceived.plus(accepted);

    if (!settings.allowOverDelivery && nextReceived.gt(ordered)) {
      throw new ValidationError(
        `Over-delivery blocked for "${poLine.description}": ordered ${toFixedMoney4(ordered)}, already received ${toFixedMoney4(prevReceived)}, attempting ${toFixedMoney4(accepted)}.`
      );
    }

    const lineVal = accepted.times(toDecimal(poLine.unitPrice)).toDecimalPlaces(4);
    totalReceiptVal = totalReceiptVal.plus(lineVal);

    let inventoryMovementId: string | null = null;
    if (poLine.inventoryItemId && accepted.gt(0)) {
      const [invItem] = await db
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.id, poLine.inventoryItemId),
            eq(inventoryItems.companyId, params.companyId)
          )
        );
      if (invItem && invItem.itemType === "INVENTORY") {
        // Post physical stock receipt via Phase 13 ledger without duplicating AP/GL bill posting
        const mov = await recordStockReceipt({
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          itemId: invItem.id,
          warehouseId: params.warehouseId,
          quantity: toFixedMoney4(accepted),
          unitCost: poLine.unitPrice,
          transactionDate: params.receiptDate,
          movementType: "PURCHASE_RECEIPT",
          sourceType: "DIRECT_RECEIPT",
          sourceId: po.id,
          sourceLineId: poLine.id,
          referenceNumber: grnNumber,
          notes: `Goods receipt ${grnNumber} for PO ${po.poNumber}`,
          skipJournalPosting: true, // Prevent duplicate AP/Inventory GL entry (GRNI explicitly deferred)
          idempotencyKey: `grn-mov-${params.idempotencyKey}-${poLine.id}`,
        });
        inventoryMovementId = mov.id;
      }
    }

    lineInserts.push({
      poLineId: poLine.id,
      inventoryItemId: poLine.inventoryItemId,
      description: poLine.description,
      quantityReceived: toFixedMoney4(accepted.plus(rejected)),
      quantityAccepted: toFixedMoney4(accepted),
      quantityRejected: toFixedMoney4(rejected),
      unitCost: poLine.unitPrice,
      totalValue: toFixedMoney4(lineVal),
      inventoryMovementId,
      notes: inputLine.notes ?? null,
      newPoQtyReceived: toFixedMoney4(nextReceived),
    });
  }

  return withTransaction(async (tx) => {
    const [grn] = await tx
      .insert(goodsReceipts)
      .values({
        companyId: params.companyId,
        grnNumber,
        poId: po.id,
        supplierId: po.supplierId,
        warehouseId: params.warehouseId,
        receiptDate: params.receiptDate,
        deliveryNoteReference: params.deliveryNoteReference ?? null,
        status: "POSTED",
        totalReceivedValue: toFixedMoney4(totalReceiptVal),
        notes: params.notes ?? null,
        receivedByUserId: params.actorUserId,
        idempotencyKey: params.idempotencyKey,
      })
      .returning();

    await tx.insert(goodsReceiptLines).values(
      lineInserts.map((l) => ({
        companyId: params.companyId,
        grnId: grn.id,
        poLineId: l.poLineId,
        inventoryItemId: l.inventoryItemId,
        description: l.description,
        quantityReceived: l.quantityReceived,
        quantityAccepted: l.quantityAccepted,
        quantityRejected: l.quantityRejected,
        unitCost: l.unitCost,
        totalValue: l.totalValue,
        inventoryMovementId: l.inventoryMovementId,
        notes: l.notes,
      }))
    );

    for (const l of lineInserts) {
      await tx
        .update(purchaseOrderLines)
        .set({ quantityReceived: l.newPoQtyReceived })
        .where(eq(purchaseOrderLines.id, l.poLineId));
    }

    const refreshedLines = await tx
      .select()
      .from(purchaseOrderLines)
      .where(eq(purchaseOrderLines.poId, po.id));
    const allReceived = refreshedLines.every((l) =>
      toDecimal(l.quantityReceived).gte(toDecimal(l.quantityOrdered))
    );
    const nextStatus: PoStatus = allReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";
    const nextReceivedValue = toDecimal(po.receivedValue).plus(totalReceiptVal);

    await tx
      .update(purchaseOrders)
      .set({
        status: nextStatus,
        receivedValue: toFixedMoney4(nextReceivedValue),
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, po.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "procurement.grn_posted",
        targetType: "goods_receipt",
        targetId: grn.id,
        metadata: { grnNumber, poNumber: po.poNumber, totalReceivedValue: grn.totalReceivedValue },
      },
      tx
    );

    return grn;
  });
}

export async function reverseGoodsReceipt(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  grnId: string;
  reversalDate: string;
  reason: string;
}) {
  const db = getDb();
  const [grn] = await db
    .select()
    .from(goodsReceipts)
    .where(and(eq(goodsReceipts.id, params.grnId), eq(goodsReceipts.companyId, params.companyId)));
  if (!grn) throw new NotFoundError("Goods receipt not found.");
  if (grn.status === "REVERSED") throw new ConflictError("Goods receipt is already reversed.");

  const lines = await db
    .select()
    .from(goodsReceiptLines)
    .where(eq(goodsReceiptLines.grnId, grn.id));

  for (const line of lines) {
    if (line.inventoryMovementId) {
      await reverseStockMovement({
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        movementId: line.inventoryMovementId,
        reversalDate: params.reversalDate,
        reason: `GRN ${grn.grnNumber} reversal: ${params.reason}`,
        idempotencyKey: `grn-rev-${grn.id}-${line.id}`,
      });
    }
  }

  const [updated] = await db
    .update(goodsReceipts)
    .set({
      status: "REVERSED",
      reversedAt: new Date(),
      reversalReason: params.reason,
    })
    .where(eq(goodsReceipts.id, grn.id))
    .returning();

  return updated;
}

export async function runThreeWayMatch(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  poId: string;
  billId: string;
  grnId?: string | null;
}) {
  const db = getDb();
  const [[po], [bill], settings] = await Promise.all([
    db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, params.poId), eq(purchaseOrders.companyId, params.companyId))),
    db
      .select()
      .from(supplierBills)
      .where(and(eq(supplierBills.id, params.billId), eq(supplierBills.companyId, params.companyId))),
    getOrInitProcurementSettings(params.companyId),
  ]);

  if (!po) throw new NotFoundError("Purchase order not found.");
  if (!bill) throw new NotFoundError("Supplier bill not found.");
  if (po.supplierId !== bill.supplierId) {
    throw new ValidationError("Supplier mismatch between Purchase Order and Supplier Bill.");
  }

  const poLines = await db
    .select()
    .from(purchaseOrderLines)
    .where(eq(purchaseOrderLines.poId, po.id));

  const orderedQty = poLines.reduce((s, l) => s.plus(toDecimal(l.quantityOrdered)), toDecimal(0));
  const receivedQty = poLines.reduce((s, l) => s.plus(toDecimal(l.quantityReceived)), toDecimal(0));
  // Use received qty vs billed proportion against PO total
  const billedQty = orderedQty;

  const evaluation = evaluateThreeWayMatch({
    orderedQty,
    receivedQty,
    billedQty,
    poAmount: po.totalAmount,
    billAmount: bill.total,
    qtyTolerancePercent: settings.qtyTolerancePercent,
    priceTolerancePercent: settings.priceTolerancePercent,
    amountToleranceValue: settings.amountToleranceValue,
  });

  const [match] = await db
    .insert(threeWayMatches)
    .values({
      companyId: params.companyId,
      poId: po.id,
      grnId: params.grnId ?? null,
      billId: bill.id,
      status: evaluation.status,
      orderedQty: toFixedMoney4(orderedQty),
      receivedQty: toFixedMoney4(receivedQty),
      billedQty: toFixedMoney4(billedQty),
      poAmount: po.totalAmount,
      billAmount: bill.total,
      quantityVariance: evaluation.quantityVariance,
      amountVariance: evaluation.amountVariance,
      withinTolerance: evaluation.withinTolerance,
    })
    .onConflictDoUpdate({
      target: [threeWayMatches.companyId, threeWayMatches.poId, threeWayMatches.billId],
      set: {
        status: evaluation.status,
        receivedQty: toFixedMoney4(receivedQty),
        quantityVariance: evaluation.quantityVariance,
        amountVariance: evaluation.amountVariance,
        withinTolerance: evaluation.withinTolerance,
      },
    })
    .returning();

  // Reconcile billed value and open commitment when matched within tolerance
  if (evaluation.withinTolerance) {
    const newBilled = toDecimal(po.billedValue).plus(toDecimal(bill.total));
    const nextCommitment = computeOpenCommitment({
      poTotalAmount: po.totalAmount,
      billedValue: newBilled,
      status: po.status as PoStatus,
    });
    const billingStatus = newBilled.gte(toDecimal(po.totalAmount))
      ? "FULLY_BILLED"
      : "PARTIALLY_BILLED";

    await db
      .update(purchaseOrders)
      .set({
        billedValue: toFixedMoney4(newBilled),
        openCommitmentAmount: nextCommitment,
        billingStatus,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, po.id));
  }

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "procurement.three_way_match_evaluated",
    targetType: "three_way_match",
    targetId: match.id,
    metadata: { poNumber: po.poNumber, billId: bill.id, status: match.status, withinTolerance: match.withinTolerance },
  });

  return match;
}

export async function resolveMatchingException(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  matchId: string;
  reason: string;
}) {
  if (params.reason.trim().length < 5) {
    throw new ValidationError("Exception approval reason must be at least 5 characters.");
  }
  const db = getDb();
  const [match] = await db
    .select()
    .from(threeWayMatches)
    .where(and(eq(threeWayMatches.id, params.matchId), eq(threeWayMatches.companyId, params.companyId)));
  if (!match) throw new NotFoundError("Three-way match record not found.");

  const [updated] = await db
    .update(threeWayMatches)
    .set({
      status: "EXCEPTION_APPROVED",
      exceptionReason: params.reason.trim(),
      resolvedByUserId: params.actorUserId,
      resolvedAt: new Date(),
    })
    .where(eq(threeWayMatches.id, match.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "procurement.match_exception_approved",
    targetType: "three_way_match",
    targetId: updated.id,
    metadata: { reason: updated.exceptionReason },
  });

  return updated;
}
