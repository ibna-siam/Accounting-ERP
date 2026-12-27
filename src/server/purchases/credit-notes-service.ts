import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  purchaseTaxRates,
  supplierBills,
  supplierCreditNoteLines,
  supplierCreditNotes,
  type TaxTreatment,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import {
  buildSupplierCreditNoteJournalLines,
  calculateDocumentTotals,
  derivePaymentStatusFromBalances,
} from "@/server/sales/calculations";
import { withTransaction } from "@/server/transactions/with-transaction";
import { allocateNextPurchaseDocumentNumber, getOrInitPurchaseSettings } from "./settings-service";

export async function listSupplierCreditNotes(companyId: string) {
  return getDb()
    .select()
    .from(supplierCreditNotes)
    .where(eq(supplierCreditNotes.companyId, companyId))
    .orderBy(desc(supplierCreditNotes.issueDate), desc(supplierCreditNotes.createdAt));
}

export async function createSupplierCreditNoteDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  originalBillId: string;
  supplierReference?: string | null;
  issueDate: string;
  reason: string;
  taxTreatment?: TaxTreatment;
  lines: Array<{
    description: string;
    quantity: string | number;
    unitPrice: string | number;
    taxRateId?: string | null;
    taxRatePercent?: string | number;
    expenseAccountId: string;
  }>;
}) {
  return withTransaction(async (tx) => {
    const [origBill] = await tx
      .select()
      .from(supplierBills)
      .where(and(eq(supplierBills.id, params.originalBillId), eq(supplierBills.companyId, params.companyId)));

    if (!origBill) throw new NotFoundError("Original supplier bill not found in this company.");
    if (origBill.status !== "ISSUED" && origBill.status !== "PARTIALLY_PAID") {
      throw new ValidationError("Supplier credit notes can only be created against issued or partially paid bills.");
    }

    const taxRateRows = await tx
      .select()
      .from(purchaseTaxRates)
      .where(eq(purchaseTaxRates.companyId, params.companyId));
    const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

    const calc = calculateDocumentTotals({
      taxTreatment: params.taxTreatment ?? (origBill.taxTreatment as TaxTreatment),
      lines: params.lines.map((l) => {
        const rate = l.taxRateId ? taxById.get(l.taxRateId) : undefined;
        return {
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          taxRatePercent: rate ? rate.ratePercent : l.taxRatePercent ?? "0",
          taxAccountId: rate ? rate.taxAccountId : null,
          incomeAccountId: l.expenseAccountId,
        };
      }),
    });

    if (toDecimal(calc.total).gt(toDecimal(origBill.outstandingBalance))) {
      throw new ValidationError("Supplier credit note total cannot exceed the bill's remaining outstanding balance.");
    }

    const [created] = await tx
      .insert(supplierCreditNotes)
      .values({
        companyId: params.companyId,
        supplierId: origBill.supplierId,
        originalBillId: origBill.id,
        creditNoteNumber: null,
        supplierReference: params.supplierReference?.trim() || null,
        issueDate: params.issueDate,
        currencyCode: origBill.currencyCode,
        taxTreatment: params.taxTreatment ?? origBill.taxTreatment,
        reason: params.reason.trim(),
        subtotal: calc.subtotal,
        taxTotal: calc.taxTotal,
        total: calc.total,
        status: "DRAFT",
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(supplierCreditNoteLines).values(
      calc.lines.map((l, idx) => ({
        companyId: params.companyId,
        creditNoteId: created.id,
        lineSequence: l.lineSequence,
        description: l.description,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        taxRateId: params.lines[idx]?.taxRateId ?? null,
        taxRatePercent: l.taxRatePercent,
        expenseAccountId: params.lines[idx].expenseAccountId,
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
        eventType: "supplier_credit_note.draft_created",
        targetType: "supplier_credit_note",
        targetId: created.id,
        metadata: { originalBillId: origBill.id, total: created.total },
      },
      tx
    );

    return created;
  });
}

export async function issueSupplierCreditNote(params: {
  organizationId: string;
  companyId: string;
  creditNoteId: string;
  actorUserId: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [cn] = await db
    .select()
    .from(supplierCreditNotes)
    .where(and(eq(supplierCreditNotes.id, params.creditNoteId), eq(supplierCreditNotes.companyId, params.companyId)));
  if (!cn) throw new NotFoundError("Supplier credit note not found.");
  if (cn.status === "ISSUED" && cn.journalEntryId) return cn;
  if (cn.status !== "DRAFT" && cn.status !== "APPROVED") {
    throw new ConflictError(`Supplier credit note cannot be issued (status: ${cn.status}).`);
  }
  if (!cn.originalBillId) {
    throw new ValidationError("Supplier credit note must reference a valid supplier bill.");
  }

  const [origBill] = await db
    .select()
    .from(supplierBills)
    .where(eq(supplierBills.id, cn.originalBillId));
  if (!origBill) throw new NotFoundError("Original supplier bill not found.");

  const newOutstanding = toDecimal(origBill.outstandingBalance).minus(toDecimal(cn.total));
  if (newOutstanding.isNegative()) {
    throw new ValidationError("Issuing this supplier credit note would over-credit the original bill.");
  }

  const settings = await getOrInitPurchaseSettings(params.companyId);
  if (!settings.defaultApAccountId) {
    throw new ValidationError("Default Accounts Payable control account must be configured in Purchase Settings.");
  }

  const cnLines = await db
    .select()
    .from(supplierCreditNoteLines)
    .where(eq(supplierCreditNoteLines.creditNoteId, cn.id))
    .orderBy(asc(supplierCreditNoteLines.lineSequence));

  const taxRateRows = await db
    .select()
    .from(purchaseTaxRates)
    .where(eq(purchaseTaxRates.companyId, params.companyId));
  const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

  const allocatedNumber = await withTransaction(async (tx) => {
    const num = await allocateNextPurchaseDocumentNumber(tx, params.companyId, "SUPPLIER_CREDIT_NOTE");
    await tx
      .update(supplierCreditNotes)
      .set({ creditNoteNumber: num, updatedAt: new Date() })
      .where(eq(supplierCreditNotes.id, cn.id));
    return num;
  });

  const journalLinesInput = buildSupplierCreditNoteJournalLines({
    apAccountId: settings.defaultApAccountId,
    defaultInputTaxAccountId: settings.defaultInputTaxAccountId,
    creditNoteNumber: allocatedNumber,
    lines: cnLines.map((l) => ({
      description: l.description,
      expenseAccountId: l.expenseAccountId,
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
      description: `Supplier Credit Note ${allocatedNumber} (${cn.reason})`,
      sourceType: "ADJUSTMENT",
      sourceId: cn.id,
      currencyCode: cn.currencyCode,
      lines: journalLinesInput,
    },
  });

  const updatedCreditApplied = toFixedMoney4(toDecimal(origBill.creditApplied).plus(toDecimal(cn.total)));
  const derivedStatus = derivePaymentStatusFromBalances({
    total: origBill.total,
    amountPaid: origBill.amountPaid,
    creditApplied: updatedCreditApplied,
  });

  return withTransaction(async (tx) => {
    await tx
      .update(supplierBills)
      .set({
        creditApplied: updatedCreditApplied,
        outstandingBalance: toFixedMoney4(newOutstanding),
        status: derivedStatus,
        updatedAt: new Date(),
      })
      .where(eq(supplierBills.id, origBill.id));

    const [updatedCn] = await tx
      .update(supplierCreditNotes)
      .set({
        status: "ISSUED",
        journalEntryId: postedJournal.id,
        issuedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(supplierCreditNotes.id, cn.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "supplier_credit_note.issued",
        targetType: "supplier_credit_note",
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
}
