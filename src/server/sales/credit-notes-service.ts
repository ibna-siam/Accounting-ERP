import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  creditNoteLines,
  creditNotes,
  invoices,
  salesTaxRates,
  type TaxTreatment,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { buildCreditNoteJournalLines, calculateDocumentTotals, type SalesLineCalcInput } from "./calculations";
import { allocateNextDocumentNumber, getOrInitSalesSettings } from "./settings-service";

export async function listCreditNotes(companyId: string) {
  return getDb()
    .select()
    .from(creditNotes)
    .where(eq(creditNotes.companyId, companyId))
    .orderBy(desc(creditNotes.issueDate), desc(creditNotes.createdAt));
}

export async function createCreditNoteDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  originalInvoiceId: string;
  issueDate: string;
  reason: string;
  taxTreatment?: TaxTreatment;
  allowRefundableCredit?: boolean;
  lines: Array<SalesLineCalcInput & { taxRateId?: string | null }>;
}) {
  return withTransaction(async (tx) => {
    const [origInvoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, params.originalInvoiceId), eq(invoices.companyId, params.companyId)));

    if (!origInvoice) throw new NotFoundError("Original invoice not found in this company.");
    const allowedStatuses = params.allowRefundableCredit
      ? ["ISSUED", "PARTIALLY_PAID", "PAID"]
      : ["ISSUED", "PARTIALLY_PAID"];
    if (!allowedStatuses.includes(origInvoice.status)) {
      throw new ValidationError("Credit notes can only be created against issued invoices.");
    }

    const taxRateRows = await tx
      .select()
      .from(salesTaxRates)
      .where(eq(salesTaxRates.companyId, params.companyId));
    const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

    const calc = calculateDocumentTotals({
      taxTreatment: params.taxTreatment ?? (origInvoice.taxTreatment as TaxTreatment),
      lines: params.lines.map((l) => {
        const rate = l.taxRateId ? taxById.get(l.taxRateId) : undefined;
        return {
          ...l,
          taxRatePercent: rate ? rate.ratePercent : l.taxRatePercent ?? "0",
          taxAccountId: rate ? rate.taxAccountId : l.taxAccountId ?? null,
        };
      }),
    });

    const maxEligible = params.allowRefundableCredit
      ? toDecimal(origInvoice.total).minus(toDecimal(origInvoice.creditApplied))
      : toDecimal(origInvoice.outstandingBalance);

    if (toDecimal(calc.total).gt(maxEligible)) {
      throw new ValidationError(
        params.allowRefundableCredit
          ? "Credit note total cannot exceed the invoice's remaining uncredited total."
          : "Credit note total cannot exceed the invoice's remaining outstanding balance."
      );
    }

    const [created] = await tx
      .insert(creditNotes)
      .values({
        companyId: params.companyId,
        customerId: origInvoice.customerId,
        originalInvoiceId: origInvoice.id,
        creditNoteNumber: null,
        issueDate: params.issueDate,
        currencyCode: origInvoice.currencyCode,
        taxTreatment: params.taxTreatment ?? origInvoice.taxTreatment,
        reason: params.reason.trim(),
        subtotal: calc.subtotal,
        taxTotal: calc.taxTotal,
        total: calc.total,
        status: "DRAFT",
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(creditNoteLines).values(
      calc.lines.map((l, idx) => ({
        companyId: params.companyId,
        creditNoteId: created.id,
        lineSequence: l.lineSequence,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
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
        eventType: "credit_note.draft_created",
        targetType: "credit_note",
        targetId: created.id,
        metadata: { originalInvoiceId: origInvoice.id, total: created.total },
      },
      tx
    );

    return created;
  });
}

export async function issueCreditNote(params: {
  organizationId: string;
  companyId: string;
  creditNoteId: string;
  actorUserId: string;
  idempotencyKey: string;
  allowRefundableCredit?: boolean;
}) {
  const db = getDb();
  const [cn] = await db
    .select()
    .from(creditNotes)
    .where(and(eq(creditNotes.id, params.creditNoteId), eq(creditNotes.companyId, params.companyId)));
  if (!cn) throw new NotFoundError("Credit note not found.");
  if (cn.status === "ISSUED" && cn.journalEntryId) return cn;
  if (cn.status !== "DRAFT") throw new ConflictError(`Credit note cannot be issued (status: ${cn.status}).`);

  const [origInvoice] = await db
    .select()
    .from(invoices)
    .where(eq(invoices.id, cn.originalInvoiceId));
  if (!origInvoice) throw new NotFoundError("Original invoice not found.");

  const rawRemaining = toDecimal(origInvoice.outstandingBalance).minus(toDecimal(cn.total));
  const maxUncredited = toDecimal(origInvoice.total).minus(toDecimal(origInvoice.creditApplied));
  if (params.allowRefundableCredit) {
    if (toDecimal(cn.total).gt(maxUncredited)) {
      throw new ValidationError("Issuing this credit note would exceed the invoice's uncredited total.");
    }
  } else if (rawRemaining.isNegative()) {
    throw new ValidationError("Issuing this credit note would over-credit the original invoice.");
  }
  const newOutstanding = rawRemaining.isNegative() ? toDecimal(0) : rawRemaining;

  const settings = await getOrInitSalesSettings(params.companyId);
  if (!settings.defaultArAccountId) {
    throw new ValidationError("Default Accounts Receivable control account must be configured in Sales Settings.");
  }

  const cnLines = await db
    .select()
    .from(creditNoteLines)
    .where(eq(creditNoteLines.creditNoteId, cn.id))
    .orderBy(asc(creditNoteLines.lineSequence));

  const taxRateRows = await db
    .select()
    .from(salesTaxRates)
    .where(eq(salesTaxRates.companyId, params.companyId));
  const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

  const allocatedNumber = await withTransaction(async (tx) => {
    const num = await allocateNextDocumentNumber(tx, params.companyId, "CREDIT_NOTE");
    await tx
      .update(creditNotes)
      .set({ creditNoteNumber: num, updatedAt: new Date() })
      .where(eq(creditNotes.id, cn.id));
    return num;
  });

  const journalLinesInput = buildCreditNoteJournalLines({
    arAccountId: settings.defaultArAccountId,
    defaultTaxPayableAccountId: settings.defaultTaxPayableAccountId,
    creditNoteNumber: allocatedNumber,
    lines: cnLines.map((l) => ({
      description: l.description,
      incomeAccountId: l.incomeAccountId,
      taxAccountId: l.taxRateId ? taxById.get(l.taxRateId)?.taxAccountId ?? null : null,
      lineSubtotal: l.lineSubtotal,
      lineTax: l.lineTax,
      lineTotal: l.lineTotal,
    })),
  });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: params.idempotencyKey,
    directInput: {
      transactionDate: cn.issueDate,
      referenceNumber: allocatedNumber,
      description: `Credit Note ${allocatedNumber} (${cn.reason})`,
      sourceType: "ADJUSTMENT",
      sourceId: cn.id,
      currencyCode: cn.currencyCode,
      lines: journalLinesInput,
    },
  });

  const updatedCreditApplied = toFixedMoney4(toDecimal(origInvoice.creditApplied).plus(toDecimal(cn.total)));

  const issued = await withTransaction(async (tx) => {
    await tx
      .update(invoices)
      .set({
        creditApplied: updatedCreditApplied,
        outstandingBalance: toFixedMoney4(newOutstanding),
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, origInvoice.id));

    const [updatedCn] = await tx
      .update(creditNotes)
      .set({
        status: "ISSUED",
        journalEntryId: postedJournal.id,
        issuedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(creditNotes.id, cn.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "credit_note.issued",
        targetType: "credit_note",
        targetId: updatedCn.id,
        metadata: {
          creditNoteNumber: updatedCn.creditNoteNumber,
          journalEntryId: postedJournal.id,
          total: updatedCn.total,
        },
      },
      tx
    );

    return updatedCn;
  });

  return issued;
}
