import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  auditLogs,
  contactAddresses,
  contacts,
  invoiceLines,
  invoices,
  paymentAllocations,
  salesTaxRates,
  type DiscountType,
  type InvoiceStatus,
  type TaxTreatment,
} from "@/lib/db/schema";
import { sendTransactionalEmail } from "@/lib/email";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidInvoiceTransition,
  buildInvoiceJournalLines,
  calculateDocumentTotals,
  calculateDueDate,
  type SalesLineCalcInput,
} from "./calculations";
import { allocateNextDocumentNumber, getOrInitSalesSettings } from "./settings-service";

export async function listInvoices(params: {
  companyId: string;
  status?: string;
  customerId?: string;
  search?: string;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(invoices)
    .where(eq(invoices.companyId, params.companyId))
    .orderBy(desc(invoices.issueDate), desc(invoices.createdAt));

  return rows.filter((r) => {
    if (params.status && r.status !== params.status) return false;
    if (params.customerId && r.customerId !== params.customerId) return false;
    if (params.search?.trim()) {
      const q = params.search.toLowerCase();
      const name = String(r.customerSnapshot?.displayName ?? "").toLowerCase();
      if (!(r.invoiceNumber ?? "").toLowerCase().includes(q) && !name.includes(q)) return false;
    }
    return true;
  });
}

export async function getInvoiceDetail(params: { companyId: string; invoiceId: string }) {
  const db = getDb();
  const [invoice] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, params.invoiceId), eq(invoices.companyId, params.companyId)));
  if (!invoice) throw new NotFoundError("Invoice not found in this company.");

  const [lines, activity] = await Promise.all([
    db
      .select()
      .from(invoiceLines)
      .where(and(eq(invoiceLines.companyId, params.companyId), eq(invoiceLines.invoiceId, invoice.id)))
      .orderBy(asc(invoiceLines.lineSequence)),
    db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.companyId, params.companyId), eq(auditLogs.targetId, invoice.id)))
      .orderBy(desc(auditLogs.createdAt))
      .limit(25),
  ]);

  return { ...invoice, lines, activity };
}

export async function createInvoiceDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  customerId: string;
  issueDate: string;
  dueDate?: string;
  paymentTermsDays?: number;
  referenceNumber?: string | null;
  currencyCode?: string;
  taxTreatment?: TaxTreatment;
  discountType?: DiscountType;
  discountValue?: string | number;
  notes?: string | null;
  terms?: string | null;
  lines: Array<SalesLineCalcInput & { unit?: string | null; taxRateId?: string | null }>;
}) {
  return withTransaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, params.customerId), eq(contacts.companyId, params.companyId)));
    if (!customer) throw new ValidationError("Customer does not belong to this company.");

    const settings = await getOrInitSalesSettings(params.companyId, tx);
    const termsDays = params.paymentTermsDays ?? customer.paymentTermsDays ?? settings.defaultPaymentTermsDays;
    const dueDate = params.dueDate ?? calculateDueDate(params.issueDate, termsDays);
    if (dueDate < params.issueDate) {
      throw new ValidationError("Invoice due date cannot be earlier than issue date.");
    }

    // Validate income accounts belong to company
    const incomeIds = Array.from(new Set(params.lines.map((l) => l.incomeAccountId)));
    const accRows = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.companyId, params.companyId), inArray(accounts.id, incomeIds)));
    if (accRows.length !== incomeIds.length) {
      throw new ValidationError("One or more line income accounts do not belong to this company.");
    }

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

    const addresses = await tx
      .select()
      .from(contactAddresses)
      .where(and(eq(contactAddresses.companyId, params.companyId), eq(contactAddresses.contactId, customer.id)));
    const billingAddr = addresses.find((a) => a.isDefaultBilling) ?? addresses[0] ?? null;
    const shippingAddr = addresses.find((a) => a.isDefaultShipping) ?? null;

    const [created] = await tx
      .insert(invoices)
      .values({
        companyId: params.companyId,
        customerId: customer.id,
        invoiceNumber: null,
        referenceNumber: params.referenceNumber ?? null,
        issueDate: params.issueDate,
        dueDate,
        paymentTermsDays: termsDays,
        currencyCode: (params.currencyCode ?? customer.defaultCurrency).toUpperCase(),
        taxTreatment: params.taxTreatment ?? "EXCLUSIVE",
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
        customerSnapshot: {
          displayName: customer.displayName,
          legalName: customer.legalName,
          email: customer.primaryEmail,
          taxId: customer.taxId,
        },
        billingAddressSnapshot: billingAddr
          ? {
              addressLine1: billingAddr.addressLine1,
              city: billingAddr.city,
              country: billingAddr.country,
            }
          : null,
        shippingAddressSnapshot: shippingAddr
          ? {
              addressLine1: shippingAddr.addressLine1,
              city: shippingAddr.city,
              country: shippingAddr.country,
            }
          : null,
        notes: params.notes ?? null,
        terms: params.terms ?? settings.defaultFooter ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(invoiceLines).values(
      calc.lines.map((l, idx) => ({
        companyId: params.companyId,
        invoiceId: created.id,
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
        eventType: "invoice.draft_created",
        targetType: "invoice",
        targetId: created.id,
        metadata: { total: created.total, currency: created.currencyCode },
      },
      tx
    );

    return created;
  });
}

export async function issueInvoice(params: {
  organizationId: string;
  companyId: string;
  invoiceId: string;
  actorUserId: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, params.invoiceId), eq(invoices.companyId, params.companyId)));

  if (!existing) throw new NotFoundError("Invoice not found.");
  if (existing.status === "ISSUED" && existing.journalEntryId) {
    return existing; // Idempotent return
  }
  assertValidInvoiceTransition(existing.status as InvoiceStatus, "ISSUED");

  const settings = await getOrInitSalesSettings(params.companyId);
  if (!settings.defaultArAccountId) {
    throw new ValidationError("Default Accounts Receivable control account must be configured in Sales Settings before issuing invoices.");
  }

  const lines = await db
    .select()
    .from(invoiceLines)
    .where(eq(invoiceLines.invoiceId, existing.id))
    .orderBy(asc(invoiceLines.lineSequence));

  const taxRateRows = await db
    .select()
    .from(salesTaxRates)
    .where(eq(salesTaxRates.companyId, params.companyId));
  const taxById = new Map(taxRateRows.map((t) => [t.id, t]));

  // Allocate sequential number atomically
  const allocatedNumber = await withTransaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, existing.id), eq(invoices.companyId, params.companyId)));
    if (fresh.invoiceNumber) return fresh.invoiceNumber;
    const num = await allocateNextDocumentNumber(tx, params.companyId, "INVOICE");
    await tx
      .update(invoices)
      .set({ invoiceNumber: num, updatedAt: new Date() })
      .where(eq(invoices.id, existing.id));
    return num;
  });

  // Build balanced journal lines and post EXCLUSIVELY via AccountingPostingService
  const journalLinesInput = buildInvoiceJournalLines({
    arAccountId: settings.defaultArAccountId,
    defaultTaxPayableAccountId: settings.defaultTaxPayableAccountId,
    invoiceNumber: allocatedNumber,
    lines: lines.map((l) => ({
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
      transactionDate: existing.issueDate,
      referenceNumber: allocatedNumber,
      description: `Sales Invoice ${allocatedNumber}`,
      sourceType: "SYSTEM",
      sourceId: existing.id,
      currencyCode: existing.currencyCode,
      exchangeRate: existing.exchangeRate,
      lines: journalLinesInput,
    },
  });

  const [issued] = await db
    .update(invoices)
    .set({
      status: "ISSUED",
      journalEntryId: postedJournal.id,
      approvedByUserId: params.actorUserId,
      issuedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, existing.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "invoice.issued",
    targetType: "invoice",
    targetId: issued.id,
    metadata: {
      invoiceNumber: issued.invoiceNumber,
      journalEntryId: postedJournal.id,
      total: issued.total,
    },
  });

  return issued;
}

export async function voidOrCancelInvoice(params: {
  organizationId: string;
  companyId: string;
  invoiceId: string;
  actorUserId: string;
  reason: string;
  reversalDate: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, params.invoiceId), eq(invoices.companyId, params.companyId)));

  if (!existing) throw new NotFoundError("Invoice not found.");
  if (existing.status === "VOID") throw new ConflictError("Invoice is already voided.");

  const activeAllocs = await db
    .select({ id: paymentAllocations.id })
    .from(paymentAllocations)
    .where(
      and(
        eq(paymentAllocations.companyId, params.companyId),
        eq(paymentAllocations.invoiceId, existing.id),
        eq(paymentAllocations.status, "ACTIVE")
      )
    );
  if (activeAllocs.length > 0) {
    throw new ConflictError("Cannot void an invoice with active payment allocations. Reverse allocations first.");
  }

  assertValidInvoiceTransition(existing.status as InvoiceStatus, "VOID");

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
    .update(invoices)
    .set({
      status: "VOID",
      outstandingBalance: "0.0000",
      reversalJournalEntryId: reversalJournalId,
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, existing.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "invoice.voided",
    targetType: "invoice",
    targetId: voided.id,
    metadata: { invoiceNumber: voided.invoiceNumber, reversalJournalId, reason: params.reason },
  });

  return voided;
}

export async function markInvoiceSent(params: {
  organizationId: string;
  companyId: string;
  invoiceId: string;
  actorUserId: string;
  mode: "MANUAL" | "EMAIL";
}) {
  const db = getDb();
  const [inv] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.id, params.invoiceId), eq(invoices.companyId, params.companyId)));
  if (!inv) throw new NotFoundError("Invoice not found.");
  if (inv.status === "DRAFT") {
    throw new AuthorizationError("Draft invoices must be issued before sending.");
  }

  let deliveryStatus = "MANUAL_SENT";
  if (params.mode === "EMAIL") {
    const recipient = String(inv.customerSnapshot?.email ?? "");
    if (!recipient) throw new ValidationError("Customer email is missing on this invoice.");
    const res = await sendTransactionalEmail({
      to: recipient,
      subject: `Invoice ${inv.invoiceNumber}`,
      text: `Invoice ${inv.invoiceNumber} for ${inv.currencyCode} ${inv.total} is due on ${inv.dueDate}.`,
      category: "invitation",
    });
    deliveryStatus = res.delivered ? "EMAIL_SENT" : "EMAIL_UNCONFIGURED";
  }

  const [updated] = await db
    .update(invoices)
    .set({ sentAt: new Date(), deliveryStatus, updatedAt: new Date() })
    .where(eq(invoices.id, inv.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "invoice.sent",
    targetType: "invoice",
    targetId: updated.id,
    metadata: { deliveryStatus },
  });

  return updated;
}
