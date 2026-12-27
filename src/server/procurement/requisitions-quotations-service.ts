import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  procurementSettings,
  purchaseRequisitionLines,
  purchaseRequisitions,
  supplierQuotationRequests,
  supplierQuotations,
  type RequisitionStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertValidRequisitionTransition, compareSupplierQuotations } from "./engine";

export async function getOrInitProcurementSettings(companyId: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(procurementSettings)
    .where(eq(procurementSettings.companyId, companyId));
  if (existing) return existing;

  const [created] = await db
    .insert(procurementSettings)
    .values({ companyId })
    .onConflictDoNothing()
    .returning();
  if (created) return created;

  const [refetched] = await db
    .select()
    .from(procurementSettings)
    .where(eq(procurementSettings.companyId, companyId));
  return refetched;
}

export async function allocateProcurementNumber(
  companyId: string,
  kind: "po" | "requisition" | "rfq" | "grn"
): Promise<string> {
  await getOrInitProcurementSettings(companyId);
  return withTransaction(async (tx) => {
    const [settings] = await tx
      .select()
      .from(procurementSettings)
      .where(eq(procurementSettings.companyId, companyId))
      .for("update");

    if (kind === "po") {
      const num = `${settings.poPrefix}${String(settings.nextPoNumber).padStart(4, "0")}`;
      await tx
        .update(procurementSettings)
        .set({ nextPoNumber: settings.nextPoNumber + 1, updatedAt: new Date() })
        .where(eq(procurementSettings.id, settings.id));
      return num;
    }
    if (kind === "requisition") {
      const num = `${settings.requisitionPrefix}${String(settings.nextRequisitionNumber).padStart(4, "0")}`;
      await tx
        .update(procurementSettings)
        .set({ nextRequisitionNumber: settings.nextRequisitionNumber + 1, updatedAt: new Date() })
        .where(eq(procurementSettings.id, settings.id));
      return num;
    }
    if (kind === "rfq") {
      const num = `${settings.rfqPrefix}${String(settings.nextRfqNumber).padStart(4, "0")}`;
      await tx
        .update(procurementSettings)
        .set({ nextRfqNumber: settings.nextRfqNumber + 1, updatedAt: new Date() })
        .where(eq(procurementSettings.id, settings.id));
      return num;
    }
    const num = `${settings.grnPrefix}${String(settings.nextGrnNumber).padStart(4, "0")}`;
    await tx
      .update(procurementSettings)
      .set({ nextGrnNumber: settings.nextGrnNumber + 1, updatedAt: new Date() })
      .where(eq(procurementSettings.id, settings.id));
    return num;
  });
}

export async function listRequisitions(companyId: string) {
  return getDb()
    .select()
    .from(purchaseRequisitions)
    .where(eq(purchaseRequisitions.companyId, companyId))
    .orderBy(desc(purchaseRequisitions.requisitionDate), desc(purchaseRequisitions.createdAt));
}

export async function createRequisition(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  department?: string;
  requisitionDate: string;
  requiredDate: string;
  preferredSupplierId?: string | null;
  currencyCode?: string;
  justification?: string | null;
  notes?: string | null;
  lines: Array<{
    inventoryItemId?: string | null;
    expenseAccountId?: string | null;
    description: string;
    quantity: string | number;
    unitCode?: string;
    estimatedUnitCost: string | number;
  }>;
}) {
  if (!params.lines.length) {
    throw new ValidationError("Purchase requisition requires at least one line.");
  }

  const requisitionNumber = await allocateProcurementNumber(params.companyId, "requisition");

  let estimatedTotal = toDecimal(0);
  const preparedLines = params.lines.map((l, idx) => {
    const qty = toDecimal(l.quantity);
    const cost = toDecimal(l.estimatedUnitCost);
    if (qty.lte(0)) throw new ValidationError(`Line ${idx + 1}: quantity must be > 0.`);
    if (cost.isNegative()) throw new ValidationError(`Line ${idx + 1}: cost cannot be negative.`);
    const lineTotal = qty.times(cost).toDecimalPlaces(4);
    estimatedTotal = estimatedTotal.plus(lineTotal);
    return {
      companyId: params.companyId,
      lineSequence: idx + 1,
      inventoryItemId: l.inventoryItemId ?? null,
      expenseAccountId: l.expenseAccountId ?? null,
      description: l.description.trim(),
      quantity: toFixedMoney4(qty),
      unitCode: (l.unitCode ?? "PCS").trim().toUpperCase(),
      estimatedUnitCost: toFixedMoney4(cost),
      estimatedTotal: toFixedMoney4(lineTotal),
    };
  });

  return withTransaction(async (tx) => {
    const [req] = await tx
      .insert(purchaseRequisitions)
      .values({
        companyId: params.companyId,
        requisitionNumber,
        requestedByUserId: params.actorUserId,
        department: params.department?.trim() ?? "",
        requisitionDate: params.requisitionDate,
        requiredDate: params.requiredDate,
        preferredSupplierId: params.preferredSupplierId ?? null,
        currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
        estimatedTotal: toFixedMoney4(estimatedTotal),
        justification: params.justification ?? null,
        notes: params.notes ?? null,
        status: "DRAFT",
      })
      .returning();

    await tx
      .insert(purchaseRequisitionLines)
      .values(preparedLines.map((l) => ({ ...l, requisitionId: req.id })));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "procurement.requisition_created",
        targetType: "purchase_requisition",
        targetId: req.id,
        metadata: { requisitionNumber, estimatedTotal: req.estimatedTotal },
      },
      tx
    );

    return req;
  });
}

export async function transitionRequisition(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  requisitionId: string;
  action: "submit" | "approve" | "reject" | "cancel";
  reason?: string | null;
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

  const target: RequisitionStatus =
    params.action === "submit"
      ? "SUBMITTED"
      : params.action === "approve"
        ? "APPROVED"
        : params.action === "reject"
          ? "REJECTED"
          : "CANCELLED";

  assertValidRequisitionTransition(req.status as RequisitionStatus, target);

  if (params.action === "approve" && req.requestedByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: requester cannot approve their own requisition.");
  }

  const [updated] = await db
    .update(purchaseRequisitions)
    .set({
      status: target,
      ...(params.action === "approve"
        ? { approvedByUserId: params.actorUserId, approvedAt: new Date() }
        : {}),
      ...(params.action === "reject" ? { rejectionReason: params.reason ?? "Rejected" } : {}),
      updatedAt: new Date(),
    })
    .where(eq(purchaseRequisitions.id, req.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: `procurement.requisition_${params.action}`,
    targetType: "purchase_requisition",
    targetId: updated.id,
    metadata: { status: target },
  });

  return updated;
}

export async function listRfqs(companyId: string) {
  return getDb()
    .select()
    .from(supplierQuotationRequests)
    .where(eq(supplierQuotationRequests.companyId, companyId))
    .orderBy(desc(supplierQuotationRequests.requestDate));
}

export async function createRfq(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  requisitionId?: string | null;
  title: string;
  requestDate: string;
  responseDeadline: string;
  requiredDeliveryDate?: string | null;
  terms?: string | null;
  invitedSupplierIds: string[];
  requestedItems: Array<{
    inventoryItemId?: string | null;
    description: string;
    quantity: string;
    unitCode: string;
  }>;
}) {
  if (!params.invitedSupplierIds.length) {
    throw new ValidationError("Select at least one supplier for the quotation request.");
  }
  const rfqNumber = await allocateProcurementNumber(params.companyId, "rfq");
  const [created] = await getDb()
    .insert(supplierQuotationRequests)
    .values({
      companyId: params.companyId,
      rfqNumber,
      requisitionId: params.requisitionId ?? null,
      title: params.title.trim(),
      requestDate: params.requestDate,
      responseDeadline: params.responseDeadline,
      requiredDeliveryDate: params.requiredDeliveryDate ?? null,
      terms: params.terms ?? null,
      status: "SENT",
      invitedSupplierIds: params.invitedSupplierIds,
      requestedItems: params.requestedItems,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "procurement.rfq_created",
    targetType: "supplier_quotation_request",
    targetId: created.id,
    metadata: { rfqNumber, supplierCount: params.invitedSupplierIds.length },
  });

  return created;
}

export async function recordSupplierQuotation(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  rfqId?: string | null;
  supplierId: string;
  quotationReference: string;
  quotationDate: string;
  validUntil?: string | null;
  currencyCode?: string;
  subtotal: string | number;
  discountTotal?: string | number;
  taxTotal?: string | number;
  deliveryCharge?: string | number;
  estimatedDeliveryDays?: number | null;
  paymentTermsDays?: number | null;
  notes?: string | null;
  lines?: Array<{
    inventoryItemId?: string | null;
    description: string;
    quantity: string;
    unitCode: string;
    unitPrice: string;
    discountAmount: string;
    taxAmount: string;
    lineTotal: string;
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

  const sub = toDecimal(params.subtotal);
  const disc = toDecimal(params.discountTotal ?? 0);
  const tax = toDecimal(params.taxTotal ?? 0);
  const deliv = toDecimal(params.deliveryCharge ?? 0);
  const total = sub.minus(disc).plus(tax).plus(deliv).toDecimalPlaces(4);

  const [created] = await db
    .insert(supplierQuotations)
    .values({
      companyId: params.companyId,
      rfqId: params.rfqId ?? null,
      supplierId: params.supplierId,
      quotationReference: params.quotationReference.trim(),
      quotationDate: params.quotationDate,
      validUntil: params.validUntil ?? null,
      currencyCode: (params.currencyCode ?? "USD").toUpperCase(),
      subtotal: toFixedMoney4(sub),
      discountTotal: toFixedMoney4(disc),
      taxTotal: toFixedMoney4(tax),
      deliveryCharge: toFixedMoney4(deliv),
      totalAmount: toFixedMoney4(total),
      estimatedDeliveryDays: params.estimatedDeliveryDays ?? null,
      paymentTermsDays: params.paymentTermsDays ?? null,
      status: "RECORDED",
      notes: params.notes ?? null,
      lines: params.lines ?? [],
      createdByUserId: params.actorUserId,
    })
    .returning();

  if (params.rfqId) {
    await db
      .update(supplierQuotationRequests)
      .set({ status: "PARTIALLY_RESPONDED", updatedAt: new Date() })
      .where(eq(supplierQuotationRequests.id, params.rfqId));
  }

  return created;
}

export async function compareQuotationsForCompany(params: { companyId: string; rfqId?: string }) {
  const db = getDb();
  const rows = await db
    .select({
      quote: supplierQuotations,
      supplierName: contacts.displayName,
    })
    .from(supplierQuotations)
    .innerJoin(contacts, eq(supplierQuotations.supplierId, contacts.id))
    .where(
      and(
        eq(supplierQuotations.companyId, params.companyId),
        ...(params.rfqId ? [eq(supplierQuotations.rfqId, params.rfqId)] : [])
      )
    );

  return compareSupplierQuotations(
    rows.map((r) => ({
      id: r.quote.id,
      supplierId: r.quote.supplierId,
      supplierName: r.supplierName,
      quotationReference: r.quote.quotationReference,
      currencyCode: r.quote.currencyCode,
      totalAmount: r.quote.totalAmount,
      discountTotal: r.quote.discountTotal,
      taxTotal: r.quote.taxTotal,
      deliveryCharge: r.quote.deliveryCharge,
      estimatedDeliveryDays: r.quote.estimatedDeliveryDays,
      paymentTermsDays: r.quote.paymentTermsDays,
      validUntil: r.quote.validUntil,
      status: r.quote.status,
    }))
  );
}

export async function selectWinningQuotation(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  quotationId: string;
  justification: string;
}) {
  if (params.justification.trim().length < 5) {
    throw new ValidationError("Selection justification must be at least 5 characters.");
  }
  const db = getDb();
  const [quote] = await db
    .select()
    .from(supplierQuotations)
    .where(
      and(
        eq(supplierQuotations.id, params.quotationId),
        eq(supplierQuotations.companyId, params.companyId)
      )
    );
  if (!quote) throw new NotFoundError("Supplier quotation not found.");

  const [updated] = await db
    .update(supplierQuotations)
    .set({
      status: "SELECTED",
      selectionJustification: params.justification.trim(),
      selectedByUserId: params.actorUserId,
    })
    .where(eq(supplierQuotations.id, quote.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "procurement.quotation_selected",
    targetType: "supplier_quotation",
    targetId: updated.id,
    metadata: { justification: updated.selectionJustification },
  });

  return updated;
}
