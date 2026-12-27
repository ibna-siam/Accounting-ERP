import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  contacts,
  estimateLines,
  estimates,
  invoiceLines,
  invoices,
  salesTaxRates,
  type DiscountType,
  type EstimateStatus,
  type TaxTreatment,
} from "@/lib/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidEstimateTransition,
  calculateDocumentTotals,
  calculateDueDate,
  type SalesLineCalcInput,
} from "./calculations";
import { allocateNextDocumentNumber, getOrInitSalesSettings } from "./settings-service";

export async function listEstimates(params: { companyId: string; status?: string }) {
  const db = getDb();
  const rows = await db
    .select()
    .from(estimates)
    .where(eq(estimates.companyId, params.companyId))
    .orderBy(desc(estimates.issueDate), desc(estimates.createdAt));

  return params.status ? rows.filter((r) => r.status === params.status) : rows;
}

export async function getEstimateDetail(params: { companyId: string; estimateId: string }) {
  const db = getDb();
  const [estimate] = await db
    .select()
    .from(estimates)
    .where(and(eq(estimates.id, params.estimateId), eq(estimates.companyId, params.companyId)));
  if (!estimate) throw new NotFoundError("Estimate not found in this company.");

  const lines = await db
    .select()
    .from(estimateLines)
    .where(and(eq(estimateLines.companyId, params.companyId), eq(estimateLines.estimateId, estimate.id)))
    .orderBy(asc(estimateLines.lineSequence));

  return { ...estimate, lines };
}

export async function createEstimate(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  customerId: string;
  issueDate: string;
  expiryDate: string;
  referenceNumber?: string | null;
  currencyCode?: string;
  taxTreatment?: TaxTreatment;
  discountType?: DiscountType;
  discountValue?: string | number;
  notes?: string | null;
  terms?: string | null;
  lines: Array<SalesLineCalcInput & { unit?: string | null; taxRateId?: string | null }>;
}) {
  if (params.expiryDate < params.issueDate) {
    throw new ValidationError("Estimate expiry date cannot be earlier than issue date.");
  }

  return withTransaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.customerId), eq(contacts.companyId, params.companyId)));
    if (!customer) throw new ValidationError("Customer does not belong to this company.");

    const taxRateRows = await tx
      .select()
      .from(salesTaxRates)
      .where(eq(salesTaxRates.companyId, params.companyId));
    const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

    const calc = calculateDocumentTotals({
      taxTreatment: params.taxTreatment ?? "EXCLUSIVE",
      discountType: params.discountType ?? "NONE",
      discountValue: params.discountValue ?? "0",
      lines: params.lines.map((l) => {
        const rate = l.taxRateId ? taxById.get(l.taxRateId) : undefined;
        return {
          ...l,
          taxRatePercent: rate ? rate.ratePercent : l.taxRatePercent ?? "0",
          taxAccountId: rate ? rate.taxAccountId : l.taxAccountId ?? null,
        };
      }),
    });

    const estimateNumber = await allocateNextDocumentNumber(tx, params.companyId, "ESTIMATE");

    const [created] = await tx
      .insert(estimates)
      .values({
        companyId: params.companyId,
        customerId: customer.id,
        estimateNumber,
        referenceNumber: params.referenceNumber ?? null,
        issueDate: params.issueDate,
        expiryDate: params.expiryDate,
        currencyCode: (params.currencyCode ?? customer.defaultCurrency).toUpperCase(),
        taxTreatment: params.taxTreatment ?? "EXCLUSIVE",
        discountType: params.discountType ?? "NONE",
        discountValue: String(params.discountValue ?? "0.0000"),
        subtotal: calc.subtotal,
        discountTotal: calc.discountTotal,
        taxTotal: calc.taxTotal,
        total: calc.total,
        status: "DRAFT",
        notes: params.notes ?? null,
        terms: params.terms ?? null,
        customerSnapshot: {
          displayName: customer.displayName,
          legalName: customer.legalName,
          email: customer.primaryEmail,
        },
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(estimateLines).values(
      calc.lines.map((l, idx) => ({
        companyId: params.companyId,
        estimateId: created.id,
        lineSequence: l.lineSequence,
        description: l.description,
        quantity: l.quantity,
        unit: params.lines[idx]?.unit ?? null,
        unitPrice: l.unitPrice,
        discountType: l.discountType,
        discountValue: l.discountValue,
        taxRateId: params.lines[idx]?.taxRateId ?? null,
        taxRatePercent: l.taxRatePercent,
        incomeAccountId: l.incomeAccountId,
        lineSubtotal: l.lineSubtotal,
        lineTax: l.lineTax,
        lineTotal: l.lineTotal,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "estimate.created",
        targetType: "estimate",
        targetId: created.id,
        metadata: { estimateNumber: created.estimateNumber, total: created.total },
      },
      tx
    );

    return created;
  });
}

export async function transitionEstimateStatus(params: {
  organizationId: string;
  companyId: string;
  estimateId: string;
  actorUserId: string;
  nextStatus: Exclude<EstimateStatus, "DRAFT" | "CONVERTED">;
}) {
  return withTransaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(estimates)
      .where(and(eq(estimates.id, params.estimateId), eq(estimates.companyId, params.companyId)));
    if (!existing) throw new NotFoundError("Estimate not found.");

    assertValidEstimateTransition(existing.status as EstimateStatus, params.nextStatus);

    const [updated] = await tx
      .update(estimates)
      .set({
        status: params.nextStatus,
        ...(params.nextStatus === "SENT" ? { sentAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(estimates.id, existing.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: `estimate.${params.nextStatus.toLowerCase()}`,
        targetType: "estimate",
        targetId: updated.id,
        metadata: { estimateNumber: updated.estimateNumber },
      },
      tx
    );

    return updated;
  });
}

export async function convertEstimateToInvoice(params: {
  organizationId: string;
  companyId: string;
  estimateId: string;
  actorUserId: string;
  issueDate: string;
}) {
  return withTransaction(async (tx) => {
    const [est] = await tx
      .select()
      .from(estimates)
      .where(and(eq(estimates.id, params.estimateId), eq(estimates.companyId, params.companyId)));
    if (!est) throw new NotFoundError("Estimate not found.");
    if (est.convertedInvoiceId || est.status === "CONVERTED") {
      throw new ConflictError("Estimate has already been converted into an invoice.");
    }
    assertValidEstimateTransition(est.status as EstimateStatus, "CONVERTED");

    const settings = await getOrInitSalesSettings(params.companyId, tx);
    const estLines = await tx
      .select()
      .from(estimateLines)
      .where(eq(estimateLines.estimateId, est.id))
      .orderBy(asc(estimateLines.lineSequence));

    const dueDate = calculateDueDate(params.issueDate, settings.defaultPaymentTermsDays);

    const [draftInvoice] = await tx
      .insert(invoices)
      .values({
        companyId: params.companyId,
        customerId: est.customerId,
        estimateId: est.id,
        invoiceNumber: null, // Allocated only upon issuance
        referenceNumber: est.estimateNumber,
        issueDate: params.issueDate,
        dueDate,
        paymentTermsDays: settings.defaultPaymentTermsDays,
        currencyCode: est.currencyCode,
        taxTreatment: est.taxTreatment,
        discountType: est.discountType,
        discountValue: est.discountValue,
        subtotal: est.subtotal,
        discountTotal: est.discountTotal,
        taxTotal: est.taxTotal,
        total: est.total,
        amountPaid: "0.0000",
        creditApplied: "0.0000",
        outstandingBalance: est.total,
        status: "DRAFT",
        customerSnapshot: est.customerSnapshot,
        notes: est.notes,
        terms: est.terms,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(invoiceLines).values(
      estLines.map((l) => {
        const incomeAcc = l.incomeAccountId ?? settings.defaultSalesAccountId;
        if (!incomeAcc) {
          throw new ValidationError("Income account is required on estimate lines or default sales settings.");
        }
        return {
          companyId: params.companyId,
          invoiceId: draftInvoice.id,
          lineSequence: l.lineSequence,
          description: l.description,
          quantity: l.quantity,
          unit: l.unit,
          unitPrice: l.unitPrice,
          discountType: l.discountType,
          discountValue: l.discountValue,
          taxRateId: l.taxRateId,
          taxRatePercent: l.taxRatePercent,
          incomeAccountId: incomeAcc,
          lineSubtotal: l.lineSubtotal,
          lineTax: l.lineTax,
          lineTotal: l.lineTotal,
        };
      })
    );

    await tx
      .update(estimates)
      .set({
        status: "CONVERTED",
        convertedInvoiceId: draftInvoice.id,
        updatedAt: new Date(),
      })
      .where(eq(estimates.id, est.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "estimate.converted",
        targetType: "estimate",
        targetId: est.id,
        metadata: { convertedInvoiceId: draftInvoice.id },
      },
      tx
    );

    return draftInvoice;
  });
}
