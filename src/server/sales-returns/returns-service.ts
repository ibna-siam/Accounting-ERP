import "server-only";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  customerRefunds,
  customerReturnLines,
  customerReturns,
  inventoryItems,
  inventoryWarehouses,
  invoices,
  returnInspections,
  returnReceiptLines,
  returnReceipts,
  salesOrders,
  salesReturnSettings,
  shipments,
  type CustomerReturnStatus,
  type ReturnDisposition,
  type ReturnSettlementPreference,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { recordStockReceipt } from "@/server/inventory/ledger-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidReturnTransition,
  computeReturnCreditTotals,
  evaluateReturnEligibility,
  validateInspectionDispositionQty,
} from "./engine";

export async function getOrInitSalesReturnSettings(companyId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(salesReturnSettings)
    .where(eq(salesReturnSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await db
    .insert(salesReturnSettings)
    .values({ companyId })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [refetched] = await db
    .select()
    .from(salesReturnSettings)
    .where(eq(salesReturnSettings.companyId, companyId));
  return refetched;
}

export async function allocateSalesReturnNumber(
  companyId: string,
  kind: "rma" | "receipt" | "refund"
): Promise<string> {
  await getOrInitSalesReturnSettings(companyId);
  return withTransaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(salesReturnSettings)
      .where(eq(salesReturnSettings.companyId, companyId))
      .for("update");

    if (kind === "rma") {
      const num = `${settings.rmaPrefix}${String(settings.nextRmaNumber).padStart(4, "0")}`;
      await tx
        .update(salesReturnSettings)
        .set({ nextRmaNumber: settings.nextRmaNumber + 1, updatedAt: new Date() })
        .where(eq(salesReturnSettings.id, settings.id));
      return num;
    }
    if (kind === "receipt") {
      const num = `${settings.returnReceiptPrefix}${String(settings.nextReturnReceiptNumber).padStart(4, "0")}`;
      await tx
        .update(salesReturnSettings)
        .set({ nextReturnReceiptNumber: settings.nextReturnReceiptNumber + 1, updatedAt: new Date() })
        .where(eq(salesReturnSettings.id, settings.id));
      return num;
    }
    const num = `${settings.refundPrefix}${String(settings.nextRefundNumber).padStart(4, "0")}`;
    await tx
      .update(salesReturnSettings)
      .set({ nextRefundNumber: settings.nextRefundNumber + 1, updatedAt: new Date() })
      .where(eq(salesReturnSettings.id, settings.id));
    return num;
  });
}

export async function listCustomerReturns(params: { companyId: string; status?: string }) {
  const rows = await getDb()
    .select({
      customerReturn: customerReturns,
      customerName: contacts.displayName,
    })
    .from(customerReturns)
    .innerJoin(contacts, eq(customerReturns.customerId, contacts.id))
    .where(eq(customerReturns.companyId, params.companyId))
    .orderBy(desc(customerReturns.requestDate), desc(customerReturns.createdAt));

  return params.status ? rows.filter((r) => r.customerReturn.status === params.status) : rows;
}

export async function getCustomerReturnDetail(params: { companyId: string; returnId: string }) {
  const db = getDb();
  const [row] = await db
    .select({ customerReturn: customerReturns, customerName: contacts.displayName })
    .from(customerReturns)
    .innerJoin(contacts, eq(customerReturns.customerId, contacts.id))
    .where(
      and(eq(customerReturns.id, params.returnId), eq(customerReturns.companyId, params.companyId))
    );
  if (!row) throw new NotFoundError("Customer return (RMA) not found.");

  const [lines, receipts, inspections, refunds] = await Promise.all([
    db
      .select()
      .from(customerReturnLines)
      .where(eq(customerReturnLines.returnId, params.returnId))
      .orderBy(asc(customerReturnLines.lineSequence)),
    db.select().from(returnReceipts).where(eq(returnReceipts.returnId, params.returnId)),
    db.select().from(returnInspections).where(eq(returnInspections.returnId, params.returnId)),
    db.select().from(customerRefunds).where(eq(customerRefunds.returnId, params.returnId)),
  ]);

  return { ...row, lines, receipts, inspections, refunds };
}

export async function createCustomerReturn(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  customerId: string;
  salesOrderId?: string | null;
  invoiceId?: string | null;
  shipmentId?: string | null;
  requestDate: string;
  expectedReturnDate?: string | null;
  returnReason: string;
  returnDescription?: string | null;
  settlementPreference?: ReturnSettlementPreference;
  currencyCode?: string;
  restockingFeePercent?: string | number;
  handlingFeeAmount?: string | number;
  internalNotes?: string | null;
  overrideReturnWindow?: boolean;
  lines: Array<{
    salesOrderLineId?: string | null;
    invoiceLineId?: string | null;
    shipmentLineId?: string | null;
    inventoryItemId?: string | null;
    incomeAccountId?: string | null;
    description: string;
    unitCode?: string;
    originalQuantity: string | number;
    requestedQuantity: string | number;
    unitPrice: string | number;
    taxRatePercent?: string | number;
  }>;
}) {
  const db = getDb();
  const settings = await getOrInitSalesReturnSettings(params.companyId);

  const [customer] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, params.customerId), eq(contacts.companyId, params.companyId)));
  if (!customer) throw new ValidationError("Customer does not belong to this company.");

  let originDate = params.requestDate;

  if (params.invoiceId) {
    const [inv] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, params.invoiceId), eq(invoices.companyId, params.companyId)));
    if (!inv) throw new ValidationError("Referenced invoice not found in this company.");
    if (inv.customerId !== params.customerId) {
      throw new ValidationError("Invoice customer does not match return customer.");
    }
    if (!["ISSUED", "PARTIALLY_PAID", "PAID"].includes(inv.status)) {
      throw new ValidationError("Returns can only reference issued/paid invoices.");
    }
    originDate = inv.issueDate;
  }

  if (params.salesOrderId) {
    const [so] = await db
      .select()
      .from(salesOrders)
      .where(
        and(eq(salesOrders.id, params.salesOrderId), eq(salesOrders.companyId, params.companyId))
      );
    if (!so || so.customerId !== params.customerId) {
      throw new ValidationError("Referenced sales order is invalid for this customer/company.");
    }
    if (!params.invoiceId) originDate = so.orderDate;
  }

  if (params.shipmentId) {
    const [shp] = await db
      .select()
      .from(shipments)
      .where(and(eq(shipments.id, params.shipmentId), eq(shipments.companyId, params.companyId)));
    if (!shp || shp.customerId !== params.customerId) {
      throw new ValidationError("Referenced shipment is invalid for this customer/company.");
    }
  }

  // Check previously requested/returned quantities across active RMAs on the same invoice/order lines
  const priorReturns = params.invoiceId
    ? await db
        .select({ line: customerReturnLines, status: customerReturns.status })
        .from(customerReturnLines)
        .innerJoin(customerReturns, eq(customerReturnLines.returnId, customerReturns.id))
        .where(
          and(
            eq(customerReturns.companyId, params.companyId),
            eq(customerReturns.invoiceId, params.invoiceId),
            ne(customerReturns.status, "CANCELLED"),
            ne(customerReturns.status, "REJECTED")
          )
        )
    : [];

  const priorByInvLine = new Map<string, ReturnType<typeof toDecimal>>();
  for (const pr of priorReturns) {
    if (pr.line.invoiceLineId) {
      priorByInvLine.set(
        pr.line.invoiceLineId,
        (priorByInvLine.get(pr.line.invoiceLineId) ?? toDecimal(0)).plus(
          toDecimal(pr.line.requestedQuantity)
        )
      );
    }
  }

  for (const l of params.lines) {
    const prevQty = l.invoiceLineId ? priorByInvLine.get(l.invoiceLineId) ?? toDecimal(0) : toDecimal(0);
    const check = evaluateReturnEligibility({
      originalQuantity: l.originalQuantity,
      previouslyReturnedQuantity: prevQty,
      requestedQuantity: l.requestedQuantity,
      originalTransactionDate: originDate,
      returnRequestDate: params.requestDate,
      returnWindowDays: params.overrideReturnWindow ? null : settings.returnWindowDays,
    });
    if (!check.eligible) {
      throw new ValidationError(check.reason ?? "Return line failed eligibility check.");
    }
  }

  const calc = computeReturnCreditTotals({
    lines: params.lines.map((l) => ({
      quantity: l.requestedQuantity,
      unitPrice: l.unitPrice,
      taxRatePercent: l.taxRatePercent ?? 0,
    })),
    restockingFeePercent: params.restockingFeePercent ?? settings.defaultRestockingFeePercent,
    handlingFeeAmount: params.handlingFeeAmount ?? 0,
  });

  const rmaNumber = await allocateSalesReturnNumber(params.companyId, "rma");

  return withTransaction(async (tx) => {
    const [rma] = await tx
      .insert(customerReturns)
      .values({
        companyId: params.companyId,
        rmaNumber,
        customerId: params.customerId,
        salesOrderId: params.salesOrderId ?? null,
        invoiceId: params.invoiceId ?? null,
        shipmentId: params.shipmentId ?? null,
        requestDate: params.requestDate,
        expectedReturnDate: params.expectedReturnDate ?? null,
        returnReason: params.returnReason.trim(),
        returnDescription: params.returnDescription ?? null,
        settlementPreference: params.settlementPreference ?? "CREDIT_NOTE",
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        subtotalAmount: calc.subtotalAmount,
        restockingFeeAmount: calc.restockingFeeAmount,
        handlingFeeAmount: calc.handlingFeeAmount,
        taxAdjustmentAmount: calc.taxAdjustmentAmount,
        netCreditAmount: calc.netCreditAmount,
        status: "DRAFT",
        internalNotes: params.internalNotes ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(customerReturnLines).values(
      params.lines.map((l, idx) => {
        const prevQty = l.invoiceLineId
          ? priorByInvLine.get(l.invoiceLineId) ?? toDecimal(0)
          : toDecimal(0);
        return {
          companyId: params.companyId,
          returnId: rma.id,
          lineSequence: idx + 1,
          salesOrderLineId: l.salesOrderLineId ?? null,
          invoiceLineId: l.invoiceLineId ?? null,
          shipmentLineId: l.shipmentLineId ?? null,
          inventoryItemId: l.inventoryItemId ?? null,
          incomeAccountId: l.incomeAccountId ?? null,
          description: l.description.trim(),
          unitCode: (l.unitCode ?? "PCS").trim().toUpperCase(),
          originalQuantity: toFixedMoney4(l.originalQuantity),
          previouslyReturnedQuantity: toFixedMoney4(prevQty),
          requestedQuantity: calc.lines[idx].quantity,
          unitPrice: calc.lines[idx].unitPrice,
          taxRatePercent: calc.lines[idx].taxRatePercent,
          lineCreditSubtotal: calc.lines[idx].lineCreditSubtotal,
          lineTaxAmount: calc.lines[idx].lineTaxAmount,
          lineNetCredit: calc.lines[idx].lineNetCredit,
        };
      })
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_return.created",
        targetType: "customer_return",
        targetId: rma.id,
        metadata: { rmaNumber: rma.rmaNumber, netCreditAmount: rma.netCreditAmount },
      },
      tx
    );

    return rma;
  });
}

export async function transitionCustomerReturn(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  action: "submit" | "review" | "approve" | "reject" | "hold" | "cancel" | "close";
  reason?: string | null;
}) {
  const db = getDb();
  const [rma] = await db
    .select()
    .from(customerReturns)
    .where(
      and(eq(customerReturns.id, params.returnId), eq(customerReturns.companyId, params.companyId))
    );
  if (!rma) throw new NotFoundError("Customer return not found.");

  const target: CustomerReturnStatus =
    params.action === "submit"
      ? "SUBMITTED"
      : params.action === "review"
        ? "UNDER_REVIEW"
        : params.action === "approve"
          ? "AWAITING_RECEIPT"
          : params.action === "reject"
            ? "REJECTED"
            : params.action === "hold"
              ? "ON_HOLD"
              : params.action === "cancel"
                ? "CANCELLED"
                : "CLOSED";

  // Allow SUBMITTED/UNDER_REVIEW/ON_HOLD -> APPROVED -> AWAITING_RECEIPT cleanly
  if (params.action === "approve") {
    assertValidReturnTransition(rma.status as CustomerReturnStatus, "APPROVED");
  } else {
    assertValidReturnTransition(rma.status as CustomerReturnStatus, target);
  }

  const settings = await getOrInitSalesReturnSettings(params.companyId);

  if (
    params.action === "approve" &&
    !settings.allowSelfApproval &&
    (rma.submittedByUserId === params.actorUserId || rma.createdByUserId === params.actorUserId)
  ) {
    throw new ConflictError("Separation of duties: submitter/creator cannot approve their own return.");
  }

  if (params.action === "reject" && (!params.reason || params.reason.trim().length < 3)) {
    throw new ValidationError("A rejection reason is mandatory when rejecting a customer return.");
  }

  if (params.action === "cancel" && rma.creditNoteId) {
    throw new ConflictError("Cannot cancel a return after a Credit Note has been generated.");
  }

  const [updated] = await db
    .update(customerReturns)
    .set({
      status: target,
      ...(params.action === "submit" ? { submittedByUserId: params.actorUserId } : {}),
      ...(params.action === "approve"
        ? { approvedByUserId: params.actorUserId, approvedAt: new Date() }
        : {}),
      ...(params.action === "reject" ? { rejectionReason: params.reason!.trim() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(customerReturns.id, rma.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: `sales_return.${params.action}`,
    targetType: "customer_return",
    targetId: updated.id,
    metadata: { rmaNumber: updated.rmaNumber, status: target },
  });

  return updated;
}

/**
 * Records physical receipt of returned goods at the warehouse.
 * IMPORTANT: Does NOT automatically restock goods into saleable inventory!
 * Goods only enter saleable stock after explicit inspection with RESTOCK disposition.
 */
export async function postReturnGoodsReceipt(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  warehouseId: string;
  receiptDate: string;
  deliveryReference?: string | null;
  notes?: string | null;
  idempotencyKey: string;
  lines: Array<{
    returnLineId: string;
    receivedQuantity: string | number;
    damagedOnArrivalQuantity?: string | number;
    missingQuantity?: string | number;
    notes?: string | null;
  }>;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(returnReceipts)
    .where(
      and(
        eq(returnReceipts.companyId, params.companyId),
        eq(returnReceipts.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [rma] = await db
    .select()
    .from(customerReturns)
    .where(
      and(eq(customerReturns.id, params.returnId), eq(customerReturns.companyId, params.companyId))
    );
  if (!rma) throw new NotFoundError("Customer return not found.");
  if (!["APPROVED", "AWAITING_RECEIPT", "PARTIALLY_RECEIVED"].includes(rma.status)) {
    throw new ValidationError("Return goods receipts require an APPROVED / AWAITING_RECEIPT RMA.");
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

  const rmaLines = await db
    .select()
    .from(customerReturnLines)
    .where(eq(customerReturnLines.returnId, rma.id));
  const lineMap = new Map(rmaLines.map((l) => [l.id, l]));

  const receiptNumber = await allocateSalesReturnNumber(params.companyId, "receipt");

  return withTransaction(async (tx) => {
    const [rcpt] = await tx
      .insert(returnReceipts)
      .values({
        companyId: params.companyId,
        receiptNumber,
        returnId: rma.id,
        warehouseId: params.warehouseId,
        shipmentId: rma.shipmentId,
        receiptDate: params.receiptDate,
        deliveryReference: params.deliveryReference ?? null,
        notes: params.notes ?? null,
        idempotencyKey: params.idempotencyKey,
        receivedByUserId: params.actorUserId,
      })
      .returning();

    for (const inputLine of params.lines) {
      const rmaLine = lineMap.get(inputLine.returnLineId);
      if (!rmaLine) throw new ValidationError("Return line does not belong to this RMA.");

      const rec = toDecimal(inputLine.receivedQuantity);
      const doa = toDecimal(inputLine.damagedOnArrivalQuantity ?? 0);
      const missing = toDecimal(inputLine.missingQuantity ?? 0);
      if (rec.lte(0) || doa.isNegative() || missing.isNegative()) {
        throw new ValidationError("Invalid return receipt quantities.");
      }

      const nextReceived = toDecimal(rmaLine.receivedQuantity).plus(rec);
      if (nextReceived.gt(toDecimal(rmaLine.requestedQuantity))) {
        throw new ValidationError(
          `Received quantity (${toFixedMoney4(nextReceived)}) cannot exceed authorized RMA quantity (${rmaLine.requestedQuantity}).`
        );
      }

      await tx.insert(returnReceiptLines).values({
        companyId: params.companyId,
        returnReceiptId: rcpt.id,
        returnLineId: rmaLine.id,
        receivedQuantity: toFixedMoney4(rec),
        damagedOnArrivalQuantity: toFixedMoney4(doa),
        missingQuantity: toFixedMoney4(missing),
        notes: inputLine.notes ?? null,
      });

      await tx
        .update(customerReturnLines)
        .set({ receivedQuantity: toFixedMoney4(nextReceived) })
        .where(eq(customerReturnLines.id, rmaLine.id));
    }

    const refreshed = await tx
      .select()
      .from(customerReturnLines)
      .where(eq(customerReturnLines.returnId, rma.id));
    const allReceived = refreshed.every((l) =>
      toDecimal(l.receivedQuantity).gte(toDecimal(l.requestedQuantity))
    );
    const nextStatus: CustomerReturnStatus = allReceived ? "RECEIVED" : "PARTIALLY_RECEIVED";

    await tx
      .update(customerReturns)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(customerReturns.id, rma.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_return.goods_received",
        targetType: "return_receipt",
        targetId: rcpt.id,
        metadata: { receiptNumber, rmaNumber: rma.rmaNumber, nextStatus },
      },
      tx
    );

    return rcpt;
  });
}

/**
 * Records structured item inspection & mixed dispositions (RESTOCK, QUARANTINE, DAMAGED, WRITE_OFF, REPAIR, REJECT_RETURN).
 * ONLY RESTOCK quantities enter saleable warehouse stock via Phase 13 recordStockReceipt(CUSTOMER_RETURN).
 */
export async function recordReturnInspection(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  returnLineId: string;
  warehouseId: string;
  inspectionDate: string;
  condition: "NEW_UNOPENED" | "OPENED_GOOD" | "DEFECTIVE" | "DAMAGED";
  disposition: ReturnDisposition;
  quantity: string | number;
  unitCostOverride?: string | number;
  inspectionNotes?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(returnInspections)
    .where(
      and(
        eq(returnInspections.companyId, params.companyId),
        eq(returnInspections.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [[rma], [line]] = await Promise.all([
    db
      .select()
      .from(customerReturns)
      .where(
        and(eq(customerReturns.id, params.returnId), eq(customerReturns.companyId, params.companyId))
      ),
    db
      .select()
      .from(customerReturnLines)
      .where(
        and(
          eq(customerReturnLines.id, params.returnLineId),
          eq(customerReturnLines.returnId, params.returnId)
        )
      ),
  ]);

  if (!rma || !line) throw new NotFoundError("Customer return or line not found.");

  const nextInspected = validateInspectionDispositionQty({
    receivedQuantity: line.receivedQuantity,
    alreadyInspectedQuantity: line.inspectedQuantity,
    dispositionQuantity: params.quantity,
  });

  const qtyFixed = toFixedMoney4(params.quantity);
  let inventoryMovementId: string | null = null;

  // Restock ONLY approved RESTOCK quantities for INVENTORY-tracked items
  if (params.disposition === "RESTOCK" && line.inventoryItemId) {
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
      const restoreCost =
        params.unitCostOverride !== undefined ? params.unitCostOverride : invItem.defaultCost;
      const mov = await recordStockReceipt({
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        itemId: invItem.id,
        warehouseId: params.warehouseId,
        quantity: qtyFixed,
        unitCost: restoreCost,
        transactionDate: params.inspectionDate,
        movementType: "CUSTOMER_RETURN",
        sourceType: "CREDIT_NOTE",
        sourceId: rma.id,
        sourceLineId: line.id,
        referenceNumber: rma.rmaNumber,
        notes: `Approved RMA restock (${rma.rmaNumber})`,
        idempotencyKey: `rma-restock-${params.idempotencyKey}`,
      });
      inventoryMovementId = mov.id;
    }
  }

  return withTransaction(async (tx) => {
    const [inspection] = await tx
      .insert(returnInspections)
      .values({
        companyId: params.companyId,
        returnId: rma.id,
        returnLineId: line.id,
        warehouseId: params.warehouseId,
        inspectionDate: params.inspectionDate,
        condition: params.condition,
        disposition: params.disposition,
        quantity: qtyFixed,
        inventoryMovementId,
        inspectionNotes: params.inspectionNotes ?? null,
        idempotencyKey: params.idempotencyKey,
        inspectedByUserId: params.actorUserId,
        approvedByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .update(customerReturnLines)
      .set({
        inspectedQuantity: nextInspected,
        ...(params.disposition === "RESTOCK"
          ? {
              restockedQuantity: toFixedMoney4(
                toDecimal(line.restockedQuantity).plus(toDecimal(qtyFixed))
              ),
            }
          : {}),
        ...(params.disposition === "QUARANTINE" || params.disposition === "REPAIR"
          ? {
              quarantinedQuantity: toFixedMoney4(
                toDecimal(line.quarantinedQuantity).plus(toDecimal(qtyFixed))
              ),
            }
          : {}),
        ...(params.disposition === "DAMAGED"
          ? {
              damagedQuantity: toFixedMoney4(
                toDecimal(line.damagedQuantity).plus(toDecimal(qtyFixed))
              ),
            }
          : {}),
        ...(params.disposition === "WRITE_OFF"
          ? {
              writtenOffQuantity: toFixedMoney4(
                toDecimal(line.writtenOffQuantity).plus(toDecimal(qtyFixed))
              ),
            }
          : {}),
      })
      .where(eq(customerReturnLines.id, line.id));

    const refreshed = await tx
      .select()
      .from(customerReturnLines)
      .where(eq(customerReturnLines.returnId, rma.id));
    const allInspected = refreshed.every(
      (l) =>
        toDecimal(l.receivedQuantity).gt(0) &&
        toDecimal(l.inspectedQuantity).gte(toDecimal(l.receivedQuantity))
    );

    if (allInspected && ["RECEIVED", "PARTIALLY_RECEIVED"].includes(rma.status)) {
      await tx
        .update(customerReturns)
        .set({ status: "INSPECTED", updatedAt: new Date() })
        .where(eq(customerReturns.id, rma.id));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_return.inspected",
        targetType: "return_inspection",
        targetId: inspection.id,
        metadata: {
          rmaNumber: rma.rmaNumber,
          disposition: params.disposition,
          quantity: qtyFixed,
          inventoryMovementId,
        },
      },
      tx
    );

    return inspection;
  });
}
