import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accounts,
  creditNotes,
  customerRefunds,
  customerReturnLines,
  customerReturns,
  invoices,
  type CustomerRefundMethod,
  type CustomerRefundStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { createCreditNoteDraft, issueCreditNote } from "@/server/sales/credit-notes-service";
import { getOrInitSalesSettings } from "@/server/sales/settings-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertValidRefundTransition } from "./engine";
import { allocateSalesReturnNumber } from "./returns-service";

/**
 * Generates and issues a Phase 7 Credit Note from an approved & inspected Customer Return.
 * Never creates a duplicate credit note engine; delegates strictly to createCreditNoteDraft & issueCreditNote.
 */
export async function generateCreditNoteForReturn(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  issueDate: string;
  autoIssue?: boolean;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [rma] = await db
    .select()
    .from(customerReturns)
    .where(
      and(eq(customerReturns.id, params.returnId), eq(customerReturns.companyId, params.companyId))
    );
  if (!rma) throw new NotFoundError("Customer return not found.");
  if (rma.creditNoteId) {
    throw new ConflictError("A credit note has already been generated for this customer return.");
  }
  if (!rma.invoiceId) {
    throw new ValidationError("An original invoice reference is required to generate a Credit Note.");
  }

  // Enforce strict rule: a return request alone never creates a credit note
  if (!["INSPECTED", "RECEIVED", "PARTIALLY_PROCESSED"].includes(rma.status)) {
    throw new ValidationError(
      `Cannot generate a credit note when return status is ${rma.status}. Goods must be received/inspected first.`
    );
  }

  const [origInvoice, salesSettings, rmaLines] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, rma.invoiceId), eq(invoices.companyId, params.companyId)))
      .then((r) => r[0]),
    getOrInitSalesSettings(params.companyId),
    db
      .select()
      .from(customerReturnLines)
      .where(eq(customerReturnLines.returnId, rma.id))
      .orderBy(asc(customerReturnLines.lineSequence)),
  ]);

  if (!origInvoice) throw new NotFoundError("Original invoice not found.");
  const preIssueOutstanding = toDecimal(origInvoice.outstandingBalance);

  // Proportionally reduce unit price if restocking/handling fees apply so Credit Note matches netCreditAmount
  const grossSub = toDecimal(rma.subtotalAmount);
  const feeTotal = toDecimal(rma.restockingFeeAmount).plus(toDecimal(rma.handlingFeeAmount));
  const netFactor =
    grossSub.gt(0) && feeTotal.gt(0)
      ? grossSub.minus(feeTotal).div(grossSub)
      : toDecimal(1);

  const cnLines = rmaLines
    .filter((l) => toDecimal(l.receivedQuantity).gt(0))
    .map((l) => {
      const incomeAccId = l.incomeAccountId ?? salesSettings.defaultSalesAccountId;
      if (!incomeAccId) {
        throw new ValidationError(
          `Return line "${l.description}" has no income account and no default sales account is configured.`
        );
      }
      const adjustedUnitPrice = toDecimal(l.unitPrice)
        .times(netFactor)
        .toDecimalPlaces(4);
      return {
        description: `${l.description} (RMA ${rma.rmaNumber})`,
        quantity: l.receivedQuantity,
        unitPrice: toFixedMoney4(adjustedUnitPrice),
        taxRatePercent: l.taxRatePercent,
        incomeAccountId: incomeAccId,
      };
    });

  if (!cnLines.length) {
    throw new ValidationError("No received return quantities eligible for credit note generation.");
  }

  const draftCn = await createCreditNoteDraft({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    originalInvoiceId: origInvoice.id,
    issueDate: params.issueDate,
    reason: `Customer Return ${rma.rmaNumber}: ${rma.returnReason}`,
    allowRefundableCredit: true,
    lines: cnLines,
  });

  const finalCn =
    params.autoIssue !== false
      ? await issueCreditNote({
          organizationId: params.organizationId,
          companyId: params.companyId,
          creditNoteId: draftCn.id,
          actorUserId: params.actorUserId,
          idempotencyKey: `rma-cn-issue-${params.idempotencyKey}`,
          allowRefundableCredit: true,
        })
      : draftCn;

  // Refundable balance = portion of issued credit note exceeding unpaid invoice balance
  const cnTotal = toDecimal(finalCn.total);
  const refundable =
    finalCn.status === "ISSUED" && cnTotal.gt(preIssueOutstanding)
      ? cnTotal.minus(preIssueOutstanding)
      : toDecimal(0);

  await db
    .update(customerReturns)
    .set({
      creditNoteId: finalCn.id,
      refundableBalance: toFixedMoney4(refundable),
      status: "PROCESSED",
      updatedAt: new Date(),
    })
    .where(eq(customerReturns.id, rma.id));

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "sales_return.credit_note_generated",
    targetType: "customer_return",
    targetId: rma.id,
    metadata: {
      rmaNumber: rma.rmaNumber,
      creditNoteId: finalCn.id,
      creditTotal: finalCn.total,
      refundableBalance: toFixedMoney4(refundable),
    },
  });

  return finalCn;
}

export async function requestCustomerRefund(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  cashBankAccountId?: string | null;
  originalPaymentId?: string | null;
  refundMethod: CustomerRefundMethod;
  refundDate: string;
  amount: string | number;
  externalReference?: string | null;
  notes?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(customerRefunds)
    .where(
      and(
        eq(customerRefunds.companyId, params.companyId),
        eq(customerRefunds.idempotencyKey, params.idempotencyKey)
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
  if (!rma.creditNoteId) {
    throw new ValidationError("A posted Credit Note is required before requesting a customer refund.");
  }

  const [cn] = await db
    .select()
    .from(creditNotes)
    .where(and(eq(creditNotes.id, rma.creditNoteId), eq(creditNotes.companyId, params.companyId)));
  if (!cn || cn.status !== "ISSUED") {
    throw new ValidationError("Linked Credit Note must be ISSUED before requesting a refund.");
  }

  const amt = toDecimal(params.amount);
  if (amt.lte(0)) throw new ValidationError("Refund amount must be greater than zero.");

  const eligibleRemaining = toDecimal(rma.refundableBalance);
  if (amt.gt(eligibleRemaining)) {
    throw new ValidationError(
      `Refund amount (${toFixedMoney4(amt)}) exceeds eligible refundable credit balance (${toFixedMoney4(eligibleRemaining)}).`
    );
  }

  if (params.refundMethod !== "ACCOUNT_CREDIT") {
    if (!params.cashBankAccountId) {
      throw new ValidationError("A Cash/Bank account is required for cash, bank, or card refunds.");
    }
    const [acc] = await db
      .select()
      .from(accounts)
      .where(
        and(eq(accounts.id, params.cashBankAccountId), eq(accounts.companyId, params.companyId))
      );
    if (!acc || acc.category !== "ASSET" || !acc.isPostable) {
      throw new ValidationError("Refund Cash/Bank account must be an active postable Asset account.");
    }
  }

  const refundNumber = await allocateSalesReturnNumber(params.companyId, "refund");

  const [refund] = await db
    .insert(customerRefunds)
    .values({
      companyId: params.companyId,
      refundNumber,
      returnId: rma.id,
      customerId: rma.customerId,
      invoiceId: rma.invoiceId,
      creditNoteId: cn.id,
      originalPaymentId: params.originalPaymentId ?? null,
      cashBankAccountId: params.cashBankAccountId ?? null,
      refundMethod: params.refundMethod,
      refundDate: params.refundDate,
      currencyCode: rma.currencyCode,
      amount: toFixedMoney4(amt),
      status: "PENDING_APPROVAL",
      externalReference: params.externalReference ?? null,
      notes: params.notes ?? null,
      idempotencyKey: params.idempotencyKey,
      requestedByUserId: params.actorUserId,
    })
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "sales_return.refund_requested",
    targetType: "customer_refund",
    targetId: refund.id,
    metadata: { refundNumber, amount: refund.amount, refundMethod: refund.refundMethod },
  });

  return refund;
}

export async function approveOrRejectRefund(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  refundId: string;
  decision: "APPROVED" | "REJECTED";
}) {
  const db = getDb();
  const [refund] = await db
    .select()
    .from(customerRefunds)
    .where(
      and(eq(customerRefunds.id, params.refundId), eq(customerRefunds.companyId, params.companyId))
    );
  if (!refund) throw new NotFoundError("Customer refund not found.");

  assertValidRefundTransition(refund.status as CustomerRefundStatus, params.decision);

  if (params.decision === "APPROVED" && refund.requestedByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: requester cannot approve their own refund.");
  }

  const [updated] = await db
    .update(customerRefunds)
    .set({
      status: params.decision,
      ...(params.decision === "APPROVED" ? { approvedByUserId: params.actorUserId } : {}),
    })
    .where(eq(customerRefunds.id, refund.id))
    .returning();

  return updated;
}

/**
 * Processes an APPROVED refund: posts Dr Accounts Receivable / Cr Cash-Bank Account
 * exclusively through AccountingPostingService and decrements RMA refundableBalance.
 */
export async function processCustomerRefund(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  refundId: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [refund] = await db
    .select()
    .from(customerRefunds)
    .where(
      and(eq(customerRefunds.id, params.refundId), eq(customerRefunds.companyId, params.companyId))
    );
  if (!refund) throw new NotFoundError("Customer refund not found.");
  if (refund.status === "PROCESSED") return refund;

  assertValidRefundTransition(refund.status as CustomerRefundStatus, "PROCESSED");

  let journalEntryId: string | null = null;
  if (refund.refundMethod !== "ACCOUNT_CREDIT") {
    const salesSettings = await getOrInitSalesSettings(params.companyId);
    if (!salesSettings.defaultArAccountId || !refund.cashBankAccountId) {
      throw new ValidationError("Default AR control account and Cash/Bank account are required.");
    }

    const posted = await AccountingPostingService.postJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      idempotencyKey: `rfd-post-je-${params.idempotencyKey}`,
      directInput: {
        transactionDate: refund.refundDate,
        referenceNumber: refund.refundNumber,
        description: `Customer Refund ${refund.refundNumber} (${refund.refundMethod})`,
        sourceType: "SYSTEM",
        sourceId: refund.id,
        currencyCode: refund.currencyCode,
        lines: [
          {
            accountId: salesSettings.defaultArAccountId,
            description: `Clear customer credit on ${refund.refundNumber}`,
            debitAmount: refund.amount,
            creditAmount: "0.0000",
          },
          {
            accountId: refund.cashBankAccountId,
            description: `Cash/Bank disbursement ${refund.refundNumber}`,
            debitAmount: "0.0000",
            creditAmount: refund.amount,
          },
        ],
      },
    });
    journalEntryId = posted.id;
  }

  return withTransaction(async (tx) => {
    if (refund.returnId) {
      const [rma] = await tx
        .select()
        .from(customerReturns)
        .where(eq(customerReturns.id, refund.returnId))
        .for("update");
      if (rma) {
        const nextBal = toDecimal(rma.refundableBalance).minus(toDecimal(refund.amount));
        if (nextBal.isNegative()) {
          throw new ValidationError("Insufficient refundable balance remaining on RMA.");
        }
        await tx
          .update(customerReturns)
          .set({
            refundableBalance: toFixedMoney4(nextBal),
            refundedAmount: toFixedMoney4(
              toDecimal(rma.refundedAmount).plus(toDecimal(refund.amount))
            ),
            updatedAt: new Date(),
          })
          .where(eq(customerReturns.id, rma.id));
      }
    }

    const [processed] = await tx
      .update(customerRefunds)
      .set({
        status: "PROCESSED",
        journalEntryId,
        processedByUserId: params.actorUserId,
        processedAt: new Date(),
      })
      .where(eq(customerRefunds.id, refund.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "sales_return.refund_processed",
        targetType: "customer_refund",
        targetId: processed.id,
        metadata: {
          refundNumber: processed.refundNumber,
          amount: processed.amount,
          journalEntryId,
        },
      },
      tx
    );

    return processed;
  });
}

export async function reverseCustomerRefund(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  refundId: string;
  reversalDate: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [refund] = await db
    .select()
    .from(customerRefunds)
    .where(
      and(eq(customerRefunds.id, params.refundId), eq(customerRefunds.companyId, params.companyId))
    );
  if (!refund) throw new NotFoundError("Customer refund not found.");
  if (refund.status === "REVERSED") {
    throw new ConflictError("Customer refund has already been reversed.");
  }

  assertValidRefundTransition(refund.status as CustomerRefundStatus, "REVERSED");

  let reversalJournalEntryId: string | null = null;
  if (refund.journalEntryId) {
    const rev = await AccountingPostingService.reverseJournal({
      organizationId: params.organizationId,
      companyId: params.companyId,
      journalEntryId: refund.journalEntryId,
      reversalDate: params.reversalDate,
      reversalReason: params.reason,
      idempotencyKey: `rfd-rev-je-${params.idempotencyKey}`,
    });
    reversalJournalEntryId = rev.id;
  }

  return withTransaction(async (tx) => {
    if (refund.returnId) {
      const [rma] = await tx
        .select()
        .from(customerReturns)
        .where(eq(customerReturns.id, refund.returnId))
        .for("update");
      if (rma) {
        await tx
          .update(customerReturns)
          .set({
            refundableBalance: toFixedMoney4(
              toDecimal(rma.refundableBalance).plus(toDecimal(refund.amount))
            ),
            refundedAmount: toFixedMoney4(
              toDecimal(rma.refundedAmount).minus(toDecimal(refund.amount))
            ),
            updatedAt: new Date(),
          })
          .where(eq(customerReturns.id, rma.id));
      }
    }

    const [reversed] = await tx
      .update(customerRefunds)
      .set({
        status: "REVERSED",
        reversalJournalEntryId,
        reversedByUserId: params.actorUserId,
        reversalReason: params.reason.trim(),
        reversedAt: new Date(),
      })
      .where(eq(customerRefunds.id, refund.id))
      .returning();

    return reversed;
  });
}
