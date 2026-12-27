import "server-only";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  auditLogs,
  contactAddresses,
  contacts,
  paymentAllocations,
  purchaseTaxRates,
  supplierBillLines,
  supplierBills,
  type DiscountType,
  type SupplierBillStatus,
  type TaxTreatment,
} from "@/lib/db/schema";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { evaluateBudgetControlForLines, recordBudgetOverride } from "@/server/budgets/control-service";
import {
  assertValidBillTransition,
  buildBillJournalLines,
  calculateDocumentTotals,
  calculateDueDate,
} from "@/server/sales/calculations";
import { withTransaction } from "@/server/transactions/with-transaction";
import { allocateNextPurchaseDocumentNumber, getOrInitPurchaseSettings } from "./settings-service";

export interface PurchaseLineInput {
  description: string;
  quantity: string | number;
  unit?: string | null;
  unitPrice: string | number;
  discountType?: DiscountType;
  discountValue?: string | number;
  taxRateId?: string | null;
  taxRatePercent?: string | number;
  expenseAccountId: string;
}

export async function listSupplierBills(params: {
  companyId: string;
  status?: string;
  supplierId?: string;
  search?: string;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(supplierBills)
    .where(eq(supplierBills.companyId, params.companyId))
    .orderBy(desc(supplierBills.issueDate), desc(supplierBills.createdAt));

  return rows.filter((r) => {
    if (params.status && r.status !== params.status) return false;
    if (params.supplierId && r.supplierId !== params.supplierId) return false;
    if (params.search?.trim()) {
      const q = params.search.toLowerCase();
      const name = String(r.supplierSnapshot?.displayName ?? "").toLowerCase();
      if (
        !(r.billNumber ?? "").toLowerCase().includes(q) &&
        !(r.supplierInvoiceNumber ?? "").toLowerCase().includes(q) &&
        !name.includes(q)
      ) {
        return false;
      }
    }
    return true;
  });
}

export async function getSupplierBillDetail(params: { companyId: string; billId: string }) {
  const db = getDb();
  const [bill] = await db
    .select()
    .from(supplierBills)
    .where(and(eq(supplierBills.id, params.billId), eq(supplierBills.companyId, params.companyId)));
  if (!bill) throw new NotFoundError("Supplier bill not found in this company.");

  const [lines, allocations, activity] = await Promise.all([
    db
      .select()
      .from(supplierBillLines)
      .where(and(eq(supplierBillLines.companyId, params.companyId), eq(supplierBillLines.billId, bill.id)))
      .orderBy(asc(supplierBillLines.lineSequence)),
    db
      .select()
      .from(paymentAllocations)
      .where(and(eq(paymentAllocations.companyId, params.companyId), eq(paymentAllocations.supplierBillId, bill.id)))
      .orderBy(desc(paymentAllocations.createdAt)),
    db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.companyId, params.companyId), eq(auditLogs.targetId, bill.id)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25),
  ]);

  return { ...bill, lines, allocations, activity };
}

export async function createSupplierBillDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  supplierId: string;
  supplierInvoiceNumber?: string | null;
  internalReference?: string | null;
  issueDate: string;
  dueDate?: string;
  paymentTermsDays?: number;
  currencyCode?: string;
  taxTreatment?: TaxTreatment;
  discountType?: DiscountType;
  discountValue?: string | number;
  notes?: string | null;
  terms?: string | null;
  allowDuplicateReference?: boolean;
  lines: PurchaseLineInput[];
}) {
  return withTransaction(async (tx) => {
    const [supplier] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.supplierId), eq(contacts.companyId, params.companyId)));
    if (!supplier) throw new ValidationError("Supplier does not belong to this company.");

    // Duplicate supplier invoice reference check
    let duplicateWarning: string | null = null;
    if (params.supplierInvoiceNumber?.trim()) {
      const ref = params.supplierInvoiceNumber.trim();
      const dupes = await tx
        .select({ id: supplierBills.id, billNumber: supplierBills.billNumber })
        .from(supplierBills)
        .where(
          and(
            eq(supplierBills.companyId, params.companyId),
            eq(supplierBills.supplierId, supplier.id),
            eq(supplierBills.supplierInvoiceNumber, ref),
            ne(supplierBills.status, "VOID")
          )
        );
      if (dupes.length > 0) {
        if (!params.allowDuplicateReference) {
          throw new ConflictError(
            `Supplier invoice reference '${ref}' already exists for this supplier. Pass allowDuplicateReference=true to proceed intentionally.`
          );
        }
        duplicateWarning = `Duplicate supplier invoice reference '${ref}' acknowledged.`;
      }
    }

    const settings = await getOrInitPurchaseSettings(params.companyId, tx);
    const termsDays = params.paymentTermsDays ?? supplier.paymentTermsDays ?? settings.defaultPaymentTermsDays;
    const dueDate = params.dueDate ?? calculateDueDate(params.issueDate, termsDays);
    if (dueDate < params.issueDate) {
      throw new ValidationError("Bill due date cannot be earlier than issue date.");
    }

    // Validate expense/asset accounts belong to company
    const expenseIds = Array.from(new Set(params.lines.map((l) => l.expenseAccountId)));
    const accRows = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, expenseIds)));
    if (accRows.length !== expenseIds.length) {
      throw new ValidationError("One or more bill line expense accounts do not belong to this company.");
    }

    const taxRateRows = await tx
      .select()
      .from(purchaseTaxRates)
      .where(eq(purchaseTaxRates.companyId, params.companyId));
    const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

    // Reuse Phase 7 exact decimal calculation engine
    const calc = calculateDocumentTotals({
      taxTreatment: params.taxTreatment ?? (settings.defaultTaxTreatment as TaxTreatment),
      discountType: params.discountType ?? "NONE",
      discountValue: params.discountValue ?? "0",
      lines: params.lines.map((l) => {
        const rate = l.taxRateId ? taxById.get(l.taxRateId) : undefined;
        return {
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          discountType: l.discountType,
          discountValue: l.discountValue,
          taxRatePercent: rate ? rate.ratePercent : l.taxRatePercent ?? "0",
          taxAccountId: rate ? rate.taxAccountId : null,
          incomeAccountId: l.expenseAccountId,
        };
      }),
    });

    const addresses = await tx
      .select()
      .from(contactAddresses)
      .where(and(eq(contactAddresses.companyId, params.companyId), eq(contactAddresses.contactId, supplier.id)));
    const billingAddr = addresses.find((a) => a.isDefaultBilling) ?? addresses[0] ?? null;

    const [created] = await tx
      .insert(supplierBills)
      .values({
        companyId: params.companyId,
        supplierId: supplier.id,
        billNumber: null,
        supplierInvoiceNumber: params.supplierInvoiceNumber?.trim() || null,
        internalReference: params.internalReference?.trim() || null,
        issueDate: params.issueDate,
        dueDate,
        paymentTermsDays: termsDays,
        currencyCode: (params.currencyCode ?? supplier.defaultCurrency).toUpperCase(),
        taxTreatment: params.taxTreatment ?? settings.defaultTaxTreatment,
        discountType: params.discountType ?? "NONE",
        discountValue: String(params.discountValue ?? "0.0000"),
        subtotal: calc.subtotal,
        discountTotal: calc.discountTotal,
        taxTotal: calc.taxTotal,
        total: calc.total,
        amountPaid: "0.0000",
        creditApplied: "0.0000",
        outstandingBalance: calc.total,
        status: "DRAFT",
        supplierSnapshot: {
          displayName: supplier.displayName,
          legalName: supplier.legalName,
          email: supplier.primaryEmail,
          taxId: supplier.taxId,
        },
        billingAddressSnapshot: billingAddr
          ? {
              addressLine1: billingAddr.addressLine1,
              city: billingAddr.city,
              country: billingAddr.country,
            }
          : null,
        notes: params.notes ?? null,
        terms: params.terms ?? settings.defaultFooter ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(supplierBillLines).values(
      calc.lines.map((l, idx) => ({
        companyId: params.companyId,
        billId: created.id,
        lineSequence: l.lineSequence,
        description: l.description,
        quantity: l.quantity,
        unit: params.lines[idx]?.unit ?? null,
        unitPrice: l.unitPrice,
        discountType: l.discountType,
        discountValue: l.discountValue,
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
        eventType: "supplier_bill.draft_created",
        targetType: "supplier_bill",
        targetId: created.id,
        metadata: { total: created.total, currency: created.currencyCode, duplicateWarning },
      },
      tx
    );

    return { bill: created, duplicateWarning };
  });
}

export async function issueSupplierBill(params: {
  organizationId: string;
  companyId: string;
  billId: string;
  actorUserId: string;
  idempotencyKey: string;
  budgetOverrideReason?: string | null;
  canOverrideBudgetControl?: boolean;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(supplierBills)
    .where(and(eq(supplierBills.id, params.billId), eq(supplierBills.companyId, params.companyId)));

  if (!existing) throw new NotFoundError("Supplier bill not found.");
  if (existing.status === "ISSUED" && existing.journalEntryId) {
    return existing; // Idempotent
  }
  assertValidBillTransition(existing.status as SupplierBillStatus, "ISSUED");

  const settings = await getOrInitPurchaseSettings(params.companyId);
  if (!settings.defaultApAccountId) {
    throw new ValidationError(
      "Default Accounts Payable control account must be configured in Purchase Settings before issuing bills."
    );
  }

  const lines = await db
    .select()
    .from(supplierBillLines)
    .where(eq(supplierBillLines.billId, existing.id))
    .orderBy(asc(supplierBillLines.lineSequence));

  // Phase 12: Posting-time Budget Control re-validation (never uses stale draft checks)
  const budgetEval = await evaluateBudgetControlForLines({
    companyId: params.companyId,
    transactionDate: existing.issueDate,
    lines: lines.map((l) => ({ accountId: l.expenseAccountId, amount: l.lineSubtotal })),
  });
  if (budgetEval.hasBlockingBreach) {
    if (!params.canOverrideBudgetControl || !params.budgetOverrideReason?.trim()) {
      const breachedCodes = budgetEval.findings
        .filter((f) => f.blocked)
        .map((f) => `${f.accountCode} (${f.periodKey})`)
        .join(", ");
      throw new ConflictError(
        `Budget control BLOCKING breach on account(s): ${breachedCodes}. Authorized override permission and reason required.`
      );
    }
    await recordBudgetOverride({
      organizationId: params.organizationId,
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      sourceType: "SUPPLIER_BILL",
      sourceId: existing.id,
      reason: params.budgetOverrideReason,
      findings: budgetEval.findings,
    });
  }

  const taxRateRows = await db
    .select()
    .from(purchaseTaxRates)
    .where(eq(purchaseTaxRates.companyId, params.companyId));
  const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

  const allocatedNumber = await withTransaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(supplierBills)
      .where(and(eq(supplierBills.id, existing.id), eq(supplierBills.companyId, params.companyId)));
    if (fresh.billNumber) return fresh.billNumber;
    const num = await allocateNextPurchaseDocumentNumber(tx, params.companyId, "BILL");
    await tx
      .update(supplierBills)
      .set({ billNumber: num, updatedAt: new Date() })
      .where(eq(supplierBills.id, existing.id));
    return num;
  });

  const journalLinesInput = buildBillJournalLines({
    apAccountId: settings.defaultApAccountId,
    defaultInputTaxAccountId: settings.defaultInputTaxAccountId,
    billNumber: allocatedNumber,
    lines: lines.map((l) => ({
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
      transactionDate: existing.issueDate,
      referenceNumber: allocatedNumber,
      description: `Supplier Bill ${allocatedNumber}`,
      sourceType: "SYSTEM",
      sourceId: existing.id,
      currencyCode: existing.currencyCode,
      exchangeRate: existing.exchangeRate,
      lines: journalLinesInput,
    },
  });

  const [issued] = await db
    .update(supplierBills)
    .set({
      status: "ISSUED",
      journalEntryId: postedJournal.id,
      approvedByUserId: params.actorUserId,
      issuedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(supplierBills.id, existing.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "supplier_bill.issued",
    targetType: "supplier_bill",
    targetId: issued.id,
    metadata: { billNumber: issued.billNumber, journalEntryId: postedJournal.id, total: issued.total },
  });

  return issued;
}

export async function voidSupplierBill(params: {
  organizationId: string;
  companyId: string;
  billId: string;
  actorUserId: string;
  reason: string;
  reversalDate: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(supplierBills)
    .where(and(eq(supplierBills.id, params.billId), eq(supplierBills.companyId, params.companyId)));

  if (!existing) throw new NotFoundError("Supplier bill not found.");
  if (existing.status === "VOID") throw new ConflictError("Supplier bill is already voided.");

  // Block voiding if active payment allocations exist
  const activeAllocs = await db
    .select({ id: paymentAllocations.id })
    .from(paymentAllocations)
    .where(
      and(
        eq(paymentAllocations.companyId, params.companyId),
        eq(paymentAllocations.supplierBillId, existing.id),
        eq(paymentAllocations.status, "ACTIVE")
      )
    );
  if (activeAllocs.length > 0) {
    throw new ConflictError("Cannot void a supplier bill with active payment allocations. Reverse allocations first.");
  }

  assertValidBillTransition(existing.status as SupplierBillStatus, "VOID");

  let reversalJournalId: string | null = null;
  if (existing.status === "ISSUED" && existing.journalEntryId) {
    const reversal = await AccountingPostingService.reverseJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      journalEntryId: existing.journalEntryId,
      reversalDate: params.reversalDate,
      reversalReason: params.reason,
      idempotencyKey: params.idempotencyKey,
    });
    reversalJournalId = reversal.id;
  }

  const [voided] = await db
    .update(supplierBills)
    .set({
      status: "VOID",
      outstandingBalance: "0.0000",
      reversalJournalEntryId: reversalJournalId,
      updatedAt: new Date(),
    })
    .where(eq(supplierBills.id, existing.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "supplier_bill.voided",
    targetType: "supplier_bill",
    targetId: voided.id,
    metadata: { billNumber: voided.billNumber, reversalJournalId, reason: params.reason },
  });

  return voided;
}
