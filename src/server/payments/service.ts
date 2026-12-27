import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  contacts,
  invoices,
  paymentAllocations,
  payments,
  supplierBills,
  type PaymentDirection,
  type PaymentMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import {
  allocateNextPurchaseDocumentNumber,
  getOrInitPurchaseSettings,
} from "@/server/purchases/settings-service";
import {
  buildCustomerReceiptJournalLines,
  buildSupplierPaymentJournalLines,
  derivePaymentStatusFromBalances,
} from "@/server/sales/calculations";
import { getOrInitSalesSettings } from "@/server/sales/settings-service";
import { withTransaction } from "@/server/transactions/with-transaction";

export interface AllocationRequestItem {
  targetId: string; // invoiceId for CUSTOMER_RECEIPT, supplierBillId for SUPPLIER_PAYMENT
  amount: string | number;
}

export async function listPayments(params: {
  companyId: string;
  direction?: PaymentDirection;
  contactId?: string;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(payments)
    .where(eq(payments.companyId, params.companyId))
    .orderBy(desc(payments.paymentDate), desc(payments.createdAt));

  return rows.filter((r) => {
    if (params.direction && r.direction !== params.direction) return false;
    if (params.contactId && r.contactId !== params.contactId) return false;
    return true;
  });
}

export async function getPaymentDetail(params: { companyId: string; paymentId: string }) {
  const db = getDb();
  const [payment] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.id, params.paymentId), eq(payments.companyId, params.companyId)));
  if (!payment) throw new NotFoundError("Payment record not found in this company.");

  const allocations = await db
    .select()
    .from(paymentAllocations)
    .where(and(eq(paymentAllocations.companyId, params.companyId), eq(paymentAllocations.paymentId, payment.id)))
    .orderBy(desc(paymentAllocations.createdAt));

  return { ...payment, allocations };
}

/**
 * Creates a Customer Receipt or Supplier Payment, posts the single authoritative GL entry
 * via AccountingPostingService, and optionally applies initial allocations without creating duplicate GL entries.
 */
export async function createAndPostPayment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  direction: PaymentDirection;
  contactId: string;
  cashBankAccountId: string;
  paymentDate: string;
  paymentMethod?: PaymentMethod;
  currencyCode?: string;
  amount: string | number;
  referenceNumber?: string | null;
  externalReference?: string | null;
  notes?: string | null;
  idempotencyKey: string;
  allocations?: AllocationRequestItem[];
}) {
  const amtDec = toDecimal(params.amount);
  if (amtDec.lte(0)) {
    throw new ValidationError("Payment amount must be greater than zero.");
  }
  const amtFixed = toFixedMoney4(amtDec);

  const db = getDb();
  // Idempotency fast-path
  const [existingIdem] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.companyId, params.companyId), eq(payments.idempotencyKey, params.idempotencyKey)));
  if (existingIdem) {
    return getPaymentDetail({ companyId: params.companyId, paymentId: existingIdem.id });
  }

  // Validate contact & cash/bank account belong to company
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, params.contactId), eq(contacts.companyId, params.companyId)));
  if (!contact) throw new ValidationError("Contact does not belong to this company.");

  const [cashBankAccount] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.cashBankAccountId), eq(accounts.companyId, params.companyId)));
  if (!cashBankAccount || cashBankAccount.category !== "ASSET" || !cashBankAccount.isPostable) {
    throw new ValidationError("Selected Cash/Bank account must be a postable Asset account in this company.");
  }

  // Resolve control account
  let controlAccountId: string;
  if (params.direction === "CUSTOMER_RECEIPT") {
    const salesSettings = await getOrInitSalesSettings(params.companyId);
    if (!salesSettings.defaultArAccountId) {
      throw new ValidationError("Default Accounts Receivable control account must be configured in Sales Settings.");
    }
    controlAccountId = salesSettings.defaultArAccountId;
  } else {
    const purchaseSettings = await getOrInitPurchaseSettings(params.companyId);
    if (!purchaseSettings.defaultApAccountId) {
      throw new ValidationError("Default Accounts Payable control account must be configured in Purchase Settings.");
    }
    controlAccountId = purchaseSettings.defaultApAccountId;
  }

  // Allocate sequential payment/receipt number atomically
  const paymentNumber = await withTransaction((tx) =>
    allocateNextPurchaseDocumentNumber(
      tx,
      params.companyId,
      params.direction === "CUSTOMER_RECEIPT" ? "CUSTOMER_RECEIPT" : "SUPPLIER_PAYMENT"
    )
  );

  // Post single GL journal entry via AccountingPostingService
  const journalLines =
    params.direction === "CUSTOMER_RECEIPT"
      ? buildCustomerReceiptJournalLines({
          cashBankAccountId: cashBankAccount.id,
          arAccountId: controlAccountId,
          paymentNumber,
          amount: amtFixed,
        })
      : buildSupplierPaymentJournalLines({
          cashBankAccountId: cashBankAccount.id,
          apAccountId: controlAccountId,
          paymentNumber,
          amount: amtFixed,
        });

  const postedJournal = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `gl-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.paymentDate,
      referenceNumber: paymentNumber,
      description:
        params.direction === "CUSTOMER_RECEIPT"
          ? `Customer Receipt ${paymentNumber}`
          : `Supplier Payment ${paymentNumber}`,
      sourceType: "SYSTEM",
      currencyCode: (params.currencyCode ?? contact.defaultCurrency).toUpperCase(),
      lines: journalLines,
    },
  });

  const [createdPayment] = await db
    .insert(payments)
    .values({
      companyId: params.companyId,
      direction: params.direction,
      contactId: contact.id,
      paymentNumber,
      paymentDate: params.paymentDate,
      paymentMethod: params.paymentMethod ?? "BANK_TRANSFER",
      cashBankAccountId: cashBankAccount.id,
      currencyCode: (params.currencyCode ?? contact.defaultCurrency).toUpperCase(),
      amount: amtFixed,
      allocatedAmount: "0.0000",
      unallocatedAmount: amtFixed,
      referenceNumber: params.referenceNumber?.trim() || null,
      externalReference: params.externalReference?.trim() || null,
      notes: params.notes ?? null,
      status: "POSTED",
      journalEntryId: postedJournal.id,
      idempotencyKey: params.idempotencyKey,
      createdByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType:
      params.direction === "CUSTOMER_RECEIPT" ? "customer_receipt.posted" : "supplier_payment.posted",
    targetType: "payment",
    targetId: createdPayment.id,
    metadata: {
      paymentNumber: createdPayment.paymentNumber,
      amount: createdPayment.amount,
      journalEntryId: postedJournal.id,
    },
  });

  // Apply initial allocations if provided
  if (params.allocations && params.allocations.length > 0) {
    for (let i = 0; i < params.allocations.length; i++) {
      const alloc = params.allocations[i];
      await allocatePayment({
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        paymentId: createdPayment.id,
        targetId: alloc.targetId,
        amount: alloc.amount,
        allocationDate: params.paymentDate,
        idempotencyKey: `${params.idempotencyKey}-alloc-${i + 1}-${alloc.targetId}`,
      });
    }
  }

  return getPaymentDetail({ companyId: params.companyId, paymentId: createdPayment.id });
}

/**
 * Concurrency-safe, row-locked payment allocation.
 * Reduces target document outstandingBalance without generating a duplicate GL posting.
 */
export async function allocatePayment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  paymentId: string;
  targetId: string;
  amount: string | number;
  allocationDate: string;
  idempotencyKey: string;
}) {
  const allocAmt = toDecimal(params.amount);
  if (allocAmt.lte(0)) {
    throw new ValidationError("Allocation amount must be greater than zero.");
  }

  return withTransaction(async (tx) => {
    // Idempotency check
    const [existingIdem] = await tx
      .select()
      .from(paymentAllocations)
      .where(
        and(
          eq(paymentAllocations.companyId, params.companyId),
          eq(paymentAllocations.idempotencyKey, params.idempotencyKey)
        )
      );
    if (existingIdem) return existingIdem;

    // Row-lock payment record (FOR UPDATE)
    const [payment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.id, params.paymentId), eq(payments.companyId, params.companyId)))
      .for("update");

    if (!payment) throw new NotFoundError("Payment not found in this company.");
    if (payment.status !== "POSTED") {
      throw new ConflictError("Only posted payments can be allocated.");
    }

    const available = toDecimal(payment.unallocatedAmount);
    if (allocAmt.gt(available)) {
      throw new ValidationError(
        `Allocation (${toFixedMoney4(allocAmt)}) exceeds unallocated payment balance (${toFixedMoney4(available)}).`
      );
    }

    if (payment.direction === "CUSTOMER_RECEIPT") {
      // Row-lock invoice (FOR UPDATE)
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, params.targetId), eq(invoices.companyId, params.companyId)))
        .for("update");
      if (!inv) throw new NotFoundError("Target invoice not found in this company.");
      if (inv.customerId !== payment.contactId) {
        throw new ValidationError("Customer receipt can only be allocated to invoices for the same customer.");
      }
      if (inv.currencyCode !== payment.currencyCode) {
        throw new ValidationError("Currency mismatch between customer receipt and invoice.");
      }
      if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") {
        throw new ConflictError(`Invoice cannot receive allocations in status ${inv.status}.`);
      }

      const invBal = toDecimal(inv.outstandingBalance);
      if (allocAmt.gt(invBal)) {
        throw new ValidationError(
          `Allocation (${toFixedMoney4(allocAmt)}) exceeds invoice outstanding balance (${toFixedMoney4(invBal)}).`
        );
      }

      const newPaid = toFixedMoney4(toDecimal(inv.amountPaid).plus(allocAmt));
      const newOutstanding = toFixedMoney4(invBal.minus(allocAmt));
      const newStatus = derivePaymentStatusFromBalances({
        total: inv.total,
        amountPaid: newPaid,
        creditApplied: inv.creditApplied,
      });

      const [allocation] = await tx
        .insert(paymentAllocations)
        .values({
          companyId: params.companyId,
          paymentId: payment.id,
          targetType: "INVOICE",
          invoiceId: inv.id,
          supplierBillId: null,
          allocatedAmount: toFixedMoney4(allocAmt),
          allocationDate: params.allocationDate,
          status: "ACTIVE",
          idempotencyKey: params.idempotencyKey,
          createdByUserId: params.actorUserId,
        })
        .returning();

      await tx
        .update(invoices)
        .set({
          amountPaid: newPaid,
          outstandingBalance: newOutstanding,
          status: newStatus,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, inv.id));

      await tx
        .update(payments)
        .set({
          allocatedAmount: toFixedMoney4(toDecimal(payment.allocatedAmount).plus(allocAmt)),
          unallocatedAmount: toFixedMoney4(available.minus(allocAmt)),
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          eventType: "payment.allocated_to_invoice",
          targetType: "payment_allocation",
          targetId: allocation.id,
          metadata: { paymentId: payment.id, invoiceId: inv.id, amount: allocation.allocatedAmount, newStatus },
        },
        tx
      );

      return allocation;
    }

    // SUPPLIER_PAYMENT -> SUPPLIER_BILL
    const [bill] = await tx
      .select()
      .from(supplierBills)
      .where(and(eq(supplierBills.id, params.targetId), eq(supplierBills.companyId, params.companyId)))
      .for("update");
    if (!bill) throw new NotFoundError("Target supplier bill not found in this company.");
    if (bill.supplierId !== payment.contactId) {
      throw new ValidationError("Supplier payment can only be allocated to bills for the same supplier.");
    }
    if (bill.currencyCode !== payment.currencyCode) {
      throw new ValidationError("Currency mismatch between supplier payment and bill.");
    }
    if (bill.status !== "ISSUED" && bill.status !== "PARTIALLY_PAID") {
      throw new ConflictError(`Supplier bill cannot receive allocations in status ${bill.status}.`);
    }

    const billBal = toDecimal(bill.outstandingBalance);
    if (allocAmt.gt(billBal)) {
      throw new ValidationError(
        `Allocation (${toFixedMoney4(allocAmt)}) exceeds bill outstanding balance (${toFixedMoney4(billBal)}).`
      );
    }

    const newPaid = toFixedMoney4(toDecimal(bill.amountPaid).plus(allocAmt));
    const newOutstanding = toFixedMoney4(billBal.minus(allocAmt));
    const newStatus = derivePaymentStatusFromBalances({
      total: bill.total,
      amountPaid: newPaid,
      creditApplied: bill.creditApplied,
    });

    const [allocation] = await tx
      .insert(paymentAllocations)
      .values({
        companyId: params.companyId,
        paymentId: payment.id,
        targetType: "SUPPLIER_BILL",
        invoiceId: null,
        supplierBillId: bill.id,
        allocatedAmount: toFixedMoney4(allocAmt),
        allocationDate: params.allocationDate,
        status: "ACTIVE",
        idempotencyKey: params.idempotencyKey,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx
      .update(supplierBills)
      .set({
        amountPaid: newPaid,
        outstandingBalance: newOutstanding,
        status: newStatus,
        updatedAt: new Date(),
      })
      .where(eq(supplierBills.id, bill.id));

    await tx
      .update(payments)
      .set({
        allocatedAmount: toFixedMoney4(toDecimal(payment.allocatedAmount).plus(allocAmt)),
        unallocatedAmount: toFixedMoney4(available.minus(allocAmt)),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "payment.allocated_to_bill",
        targetType: "payment_allocation",
        targetId: allocation.id,
        metadata: { paymentId: payment.id, supplierBillId: bill.id, amount: allocation.allocatedAmount, newStatus },
      },
      tx
    );

    return allocation;
  });
}

/**
 * Reverses an active payment allocation atomically, restoring payment unallocated balance
 * and target invoice/bill outstanding balance and status.
 */
export async function reversePaymentAllocation(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  allocationId: string;
  reason: string;
}) {
  return withTransaction(async (tx) => {
    const [alloc] = await tx
      .select()
      .from(paymentAllocations)
      .where(and(eq(paymentAllocations.id, params.allocationId), eq(paymentAllocations.companyId, params.companyId)))
      .for("update");
    if (!alloc) throw new NotFoundError("Payment allocation not found in this company.");
    if (alloc.status === "REVERSED") throw new ConflictError("Payment allocation is already reversed.");

    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, alloc.paymentId))
      .for("update");
    const amt = toDecimal(alloc.allocatedAmount);

    if (alloc.targetType === "INVOICE" && alloc.invoiceId) {
      const [inv] = await tx.select().from(invoices).where(eq(invoices.id, alloc.invoiceId)).for("update");
      const newPaid = toFixedMoney4(toDecimal(inv.amountPaid).minus(amt));
      const newOutstanding = toFixedMoney4(toDecimal(inv.outstandingBalance).plus(amt));
      const newStatus = derivePaymentStatusFromBalances({
        total: inv.total,
        amountPaid: newPaid,
        creditApplied: inv.creditApplied,
      });

      await tx
        .update(invoices)
        .set({ amountPaid: newPaid, outstandingBalance: newOutstanding, status: newStatus, updatedAt: new Date() })
        .where(eq(invoices.id, inv.id));
    } else if (alloc.targetType === "SUPPLIER_BILL" && alloc.supplierBillId) {
      const [bill] = await tx
        .select()
        .from(supplierBills)
        .where(eq(supplierBills.id, alloc.supplierBillId))
        .for("update");
      const newPaid = toFixedMoney4(toDecimal(bill.amountPaid).minus(amt));
      const newOutstanding = toFixedMoney4(toDecimal(bill.outstandingBalance).plus(amt));
      const newStatus = derivePaymentStatusFromBalances({
        total: bill.total,
        amountPaid: newPaid,
        creditApplied: bill.creditApplied,
      });

      await tx
        .update(supplierBills)
        .set({ amountPaid: newPaid, outstandingBalance: newOutstanding, status: newStatus, updatedAt: new Date() })
        .where(eq(supplierBills.id, bill.id));
    }

    await tx
      .update(payments)
      .set({
        allocatedAmount: toFixedMoney4(toDecimal(payment.allocatedAmount).minus(amt)),
        unallocatedAmount: toFixedMoney4(toDecimal(payment.unallocatedAmount).plus(amt)),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));

    const [reversed] = await tx
      .update(paymentAllocations)
      .set({
        status: "REVERSED",
        reversedAt: new Date(),
        reversedByUserId: params.actorUserId,
        reversalReason: params.reason.trim(),
      })
      .where(eq(paymentAllocations.id, alloc.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "payment.allocation_reversed",
        targetType: "payment_allocation",
        targetId: reversed.id,
        metadata: { paymentId: payment.id, reason: params.reason, amount: reversed.allocatedAmount },
      },
      tx
    );

    return reversed;
  });
}
