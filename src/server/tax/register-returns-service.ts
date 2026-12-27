import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/lib/db";
import {
  accounts,
  creditNotes,
  expenseClaimLines,
  expenseClaims,
  invoices,
  journalEntries,
  journalLines,
  purchaseSettings,
  salesSettings,
  supplierBills,
  supplierCreditNotes,
  taxAdjustments,
  taxJurisdictions,
  taxPeriods,
  taxReturns,
  taxTransactions,
  withholdingTaxTransactions,
  type TaxPeriodStatus,
  type TaxReportingFrequency,
  type TaxReturnStatus,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  aggregateVatGstReturnBoxes,
  assertValidTaxPeriodTransition,
  assertValidTaxReturnTransition,
} from "./engine";

/**
 * Synchronizes authoritative posted documents (Invoices, Credit Notes, Supplier Bills, Supplier Credit Notes)
 * into the centralized tax_transactions register idempotently. Draft/Void documents are strictly excluded.
 */
export async function syncPostedTaxRegister(companyId: string) {
  const db = getDb();
  const [postedInvs, postedCns, postedBills, postedScns, postedExpLines] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, companyId),
          inArray(invoices.status, ["ISSUED", "PARTIALLY_PAID", "PAID"])
        )
      ),
    db
      .select()
      .from(creditNotes)
      .where(and(eq(creditNotes.companyId, companyId), eq(creditNotes.status, "ISSUED"))),
    db
      .select()
      .from(supplierBills)
      .where(
        and(
          eq(supplierBills.companyId, companyId),
          inArray(supplierBills.status, ["ISSUED", "PARTIALLY_PAID", "PAID"])
        )
      ),
    db
      .select()
      .from(supplierCreditNotes)
      .where(
        and(eq(supplierCreditNotes.companyId, companyId), eq(supplierCreditNotes.status, "ISSUED"))
      ),
    db
      .select({
        claim: expenseClaims,
        line: expenseClaimLines,
      })
      .from(expenseClaimLines)
      .innerJoin(expenseClaims, eq(expenseClaimLines.claimId, expenseClaims.id))
      .where(
        and(
          eq(expenseClaims.companyId, companyId),
          inArray(expenseClaims.status, [
            "POSTED",
            "REIMBURSEMENT_PENDING",
            "REIMBURSED",
            "CLOSED",
          ])
        )
      ),
  ]);

  const rowsToUpsert: Array<typeof taxTransactions.$inferInsert> = [];

  for (const inv of postedInvs) {
    const taxAmt = toDecimal(inv.taxTotal);
    rowsToUpsert.push({
      companyId,
      taxCode: inv.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO" : "STD-OUT",
      direction: "OUTPUT",
      taxCategory: inv.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO_RATED" : "STANDARD",
      sourceType: "INVOICE",
      sourceId: inv.id,
      sourceNumber: inv.invoiceNumber ?? inv.id.slice(0, 8),
      transactionDate: inv.issueDate,
      reportingDate: inv.issueDate,
      taxTreatment: inv.taxTreatment,
      taxableAmount: inv.subtotal,
      taxAmount: inv.taxTotal,
      recoverableTaxAmount: "0.0000",
      nonRecoverableTaxAmount: "0.0000",
      journalEntryId: inv.journalEntryId,
    });
  }

  for (const cn of postedCns) {
    const taxAmt = toDecimal(cn.taxTotal);
    rowsToUpsert.push({
      companyId,
      taxCode: cn.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO" : "STD-OUT",
      direction: "OUTPUT",
      taxCategory: cn.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO_RATED" : "STANDARD",
      sourceType: "CREDIT_NOTE",
      sourceId: cn.id,
      sourceNumber: cn.creditNoteNumber ?? cn.id.slice(0, 8),
      transactionDate: cn.issueDate,
      reportingDate: cn.issueDate,
      taxTreatment: cn.taxTreatment,
      taxableAmount: toFixedMoney4(toDecimal(cn.subtotal).negated()),
      taxAmount: toFixedMoney4(taxAmt.negated()),
      recoverableTaxAmount: "0.0000",
      nonRecoverableTaxAmount: "0.0000",
      journalEntryId: cn.journalEntryId,
      isReversed: true,
    });
  }

  for (const bill of postedBills) {
    const taxAmt = toDecimal(bill.taxTotal);
    rowsToUpsert.push({
      companyId,
      taxCode: bill.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO" : "STD-IN",
      direction: "INPUT",
      taxCategory: bill.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO_RATED" : "STANDARD",
      sourceType: "SUPPLIER_BILL",
      sourceId: bill.id,
      sourceNumber: bill.billNumber ?? bill.id.slice(0, 8),
      transactionDate: bill.issueDate,
      reportingDate: bill.issueDate,
      taxTreatment: bill.taxTreatment,
      taxableAmount: bill.subtotal,
      taxAmount: bill.taxTotal,
      recoverableTaxAmount: bill.taxTotal,
      nonRecoverableTaxAmount: "0.0000",
      journalEntryId: bill.journalEntryId,
    });
  }

  for (const scn of postedScns) {
    const taxAmt = toDecimal(scn.taxTotal);
    rowsToUpsert.push({
      companyId,
      taxCode: scn.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO" : "STD-IN",
      direction: "INPUT",
      taxCategory: scn.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO_RATED" : "STANDARD",
      sourceType: "SUPPLIER_CREDIT_NOTE",
      sourceId: scn.id,
      sourceNumber: scn.creditNoteNumber ?? scn.id.slice(0, 8),
      transactionDate: scn.issueDate,
      reportingDate: scn.issueDate,
      taxTreatment: scn.taxTreatment,
      taxableAmount: toFixedMoney4(toDecimal(scn.subtotal).negated()),
      taxAmount: toFixedMoney4(taxAmt.negated()),
      recoverableTaxAmount: toFixedMoney4(taxAmt.negated()),
      nonRecoverableTaxAmount: "0.0000",
      journalEntryId: scn.journalEntryId,
      isReversed: true,
    });
  }

  for (const { claim, line } of postedExpLines) {
    if (claim.reversalJournalEntryId || line.lineStatus === "REJECTED") continue;
    const taxAmt = toDecimal(line.taxAmount);
    rowsToUpsert.push({
      companyId,
      taxCodeId: line.taxCodeId,
      taxCode:
        line.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO" : "EXP-IN",
      direction: "INPUT",
      taxCategory:
        line.taxTreatment === "EXEMPT" ? "EXEMPT" : taxAmt.isZero() ? "ZERO_RATED" : "STANDARD",
      sourceType: "EXPENSE_CLAIM_LINE",
      sourceId: line.id,
      sourceNumber: `${claim.claimNumber}-L${line.lineNumber}`,
      transactionDate: line.expenseDate,
      reportingDate: claim.claimDate,
      taxTreatment: line.taxTreatment,
      taxableAmount: line.taxableAmount,
      taxAmount: line.taxAmount,
      recoverableTaxAmount: line.recoverableTaxAmount,
      nonRecoverableTaxAmount: line.nonRecoverableTaxAmount,
      journalEntryId: claim.journalEntryId,
    });
  }

  if (rowsToUpsert.length > 0) {
    await db.insert(taxTransactions).values(rowsToUpsert).onConflictDoNothing();
  }
}

export async function listTaxTransactions(params: {
  companyId: string;
  direction?: string;
  startDate?: string;
  endDate?: string;
}) {
  await syncPostedTaxRegister(params.companyId);
  const conds = [eq(taxTransactions.companyId, params.companyId)];
  if (params.direction) conds.push(eq(taxTransactions.direction, params.direction));
  if (params.startDate) conds.push(gte(taxTransactions.reportingDate, params.startDate));
  if (params.endDate) conds.push(lte(taxTransactions.reportingDate, params.endDate));

  return getDb()
    .select()
    .from(taxTransactions)
    .where(and(...conds))
    .orderBy(desc(taxTransactions.reportingDate), desc(taxTransactions.createdAt))
    .limit(300);
}

export async function createTaxAdjustment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  jurisdictionId?: string | null;
  taxPeriodId?: string | null;
  adjustmentType: "OUTPUT_TAX" | "INPUT_TAX" | "PRIOR_PERIOD" | "ROUNDING" | "CORRECTION";
  direction: "INCREASE_LIABILITY" | "DECREASE_LIABILITY";
  adjustmentDate: string;
  taxableAmount?: string | number;
  taxAmount: string | number;
  taxAccountId: string;
  offsetAccountId: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(taxAdjustments)
    .where(
      and(
        eq(taxAdjustments.companyId, params.companyId),
        eq(taxAdjustments.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const amt = toDecimal(params.taxAmount);
  if (amt.lte(0)) throw new ValidationError("Tax adjustment amount must be greater than zero.");

  const [countRow] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(taxAdjustments)
    .where(eq(taxAdjustments.companyId, params.companyId));
  const adjustmentNumber = `TADJ-${String((countRow?.c ?? 0) + 1).padStart(4, "0")}`;

  const [created] = await db
    .insert(taxAdjustments)
    .values({
      companyId: params.companyId,
      adjustmentNumber,
      jurisdictionId: params.jurisdictionId ?? null,
      taxPeriodId: params.taxPeriodId ?? null,
      adjustmentType: params.adjustmentType,
      direction: params.direction,
      adjustmentDate: params.adjustmentDate,
      taxableAmount: toFixedMoney4(params.taxableAmount ?? 0),
      taxAmount: toFixedMoney4(amt),
      taxAccountId: params.taxAccountId,
      offsetAccountId: params.offsetAccountId,
      reason: params.reason.trim(),
      status: "SUBMITTED",
      idempotencyKey: params.idempotencyKey,
      createdByUserId: params.actorUserId,
    })
    .returning();

  return created;
}

export async function approveAndPostTaxAdjustment(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  adjustmentId: string;
}) {
  const db = getDb();
  const [adj] = await db
    .select()
    .from(taxAdjustments)
    .where(
      and(eq(taxAdjustments.id, params.adjustmentId), eq(taxAdjustments.companyId, params.companyId))
    );
  if (!adj) throw new NotFoundError("Tax adjustment not found.");
  if (adj.status === "POSTED") return adj;
  if (adj.createdByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: creator cannot approve their own tax adjustment.");
  }

  const lines =
    adj.direction === "INCREASE_LIABILITY"
      ? [
          {
            accountId: adj.offsetAccountId,
            description: `Tax adjustment ${adj.adjustmentNumber}`,
            debitAmount: adj.taxAmount,
            creditAmount: "0.0000",
          },
          {
            accountId: adj.taxAccountId,
            description: `Tax liability increase ${adj.adjustmentNumber}`,
            debitAmount: "0.0000",
            creditAmount: adj.taxAmount,
          },
        ]
      : [
          {
            accountId: adj.taxAccountId,
            description: `Tax liability reduction ${adj.adjustmentNumber}`,
            debitAmount: adj.taxAmount,
            creditAmount: "0.0000",
          },
          {
            accountId: adj.offsetAccountId,
            description: `Tax adjustment offset ${adj.adjustmentNumber}`,
            debitAmount: "0.0000",
            creditAmount: adj.taxAmount,
          },
        ];

  const posted = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `tadj-je-${adj.id}`,
    directInput: {
      transactionDate: adj.adjustmentDate,
      referenceNumber: adj.adjustmentNumber,
      description: `Tax Adjustment ${adj.adjustmentNumber}: ${adj.reason}`,
      sourceType: "ADJUSTMENT",
      sourceId: adj.id,
      lines,
    },
  });

  const [updated] = await db
    .update(taxAdjustments)
    .set({
      status: "POSTED",
      journalEntryId: posted.id,
      approvedByUserId: params.actorUserId,
      approvedAt: new Date(),
    })
    .where(eq(taxAdjustments.id, adj.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "tax.adjustment_posted",
    targetType: "tax_adjustment",
    targetId: updated.id,
    metadata: { adjustmentNumber: updated.adjustmentNumber, journalEntryId: posted.id },
  });

  return updated;
}

export async function listTaxPeriods(companyId: string) {
  return getDb()
    .select()
    .from(taxPeriods)
    .where(eq(taxPeriods.companyId, companyId))
    .orderBy(desc(taxPeriods.startDate));
}

export async function createTaxPeriod(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  jurisdictionId: string;
  periodKey: string;
  frequency: TaxReportingFrequency;
  startDate: string;
  endDate: string;
  filingDueDate: string;
}) {
  if (params.endDate < params.startDate) {
    throw new ValidationError("Tax period endDate cannot be earlier than startDate.");
  }
  const [jur] = await getDb()
    .select()
    .from(taxJurisdictions)
    .where(
      and(
        eq(taxJurisdictions.id, params.jurisdictionId),
        eq(taxJurisdictions.companyId, params.companyId)
      )
    );
  if (!jur) throw new ValidationError("Tax jurisdiction not found in this company.");

  const [created] = await getDb()
    .insert(taxPeriods)
    .values({
      companyId: params.companyId,
      jurisdictionId: jur.id,
      periodKey: params.periodKey.trim().toUpperCase(),
      frequency: params.frequency,
      startDate: params.startDate,
      endDate: params.endDate,
      filingDueDate: params.filingDueDate,
      status: "OPEN",
      createdByUserId: params.actorUserId,
    })
    .returning();

  return created;
}

export async function reopenTaxPeriod(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  periodId: string;
  reason: string;
}) {
  if (params.reason.trim().length < 5) {
    throw new ValidationError("Reopen reason must be at least 5 characters.");
  }
  const db = getDb();
  const [period] = await db
    .select()
    .from(taxPeriods)
    .where(and(eq(taxPeriods.id, params.periodId), eq(taxPeriods.companyId, params.companyId)));
  if (!period) throw new NotFoundError("Tax period not found.");

  assertValidTaxPeriodTransition(period.status as TaxPeriodStatus, "REOPENED");

  const [updated] = await db
    .update(taxPeriods)
    .set({
      status: "REOPENED",
      reopenedReason: params.reason.trim(),
      updatedAt: new Date(),
    })
    .where(eq(taxPeriods.id, period.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "tax.period_reopened",
    targetType: "tax_period",
    targetId: updated.id,
    metadata: { periodKey: updated.periodKey, reason: updated.reopenedReason },
  });

  return updated;
}

export async function listVatGstReturns(companyId: string) {
  return getDb()
    .select()
    .from(taxReturns)
    .where(eq(taxReturns.companyId, companyId))
    .orderBy(desc(taxReturns.createdAt));
}

export async function prepareVatGstReturnDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  taxPeriodId: string;
}) {
  const db = getDb();
  const [period] = await db
    .select()
    .from(taxPeriods)
    .where(and(eq(taxPeriods.id, params.taxPeriodId), eq(taxPeriods.companyId, params.companyId)));
  if (!period) throw new NotFoundError("Tax period not found.");

  if (period.status === "FINALIZED") {
    throw new ConflictError("Tax period is already FINALIZED. Reopen the period with elevated authorization before preparing a revised return.");
  }

  // Prevent duplicate finalized returns
  const [existingFinalized] = await db
    .select()
    .from(taxReturns)
    .where(
      and(
        eq(taxReturns.companyId, params.companyId),
        eq(taxReturns.taxPeriodId, period.id),
        eq(taxReturns.status, "FINALIZED")
      )
    );
  if (existingFinalized) {
    throw new ConflictError(`A FINALIZED tax return (${existingFinalized.returnNumber}) already exists for period ${period.periodKey}.`);
  }

  await syncPostedTaxRegister(params.companyId);

  const [txRows, adjRows, countRow] = await Promise.all([
    db
      .select()
      .from(taxTransactions)
      .where(
        and(
          eq(taxTransactions.companyId, params.companyId),
          gte(taxTransactions.reportingDate, period.startDate),
          lte(taxTransactions.reportingDate, period.endDate)
        )
      ),
    db
      .select()
      .from(taxAdjustments)
      .where(
        and(
          eq(taxAdjustments.companyId, params.companyId),
          eq(taxAdjustments.status, "POSTED"),
          gte(taxAdjustments.adjustmentDate, period.startDate),
          lte(taxAdjustments.adjustmentDate, period.endDate)
        )
      ),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(taxReturns)
      .where(eq(taxReturns.companyId, params.companyId))
      .then((r) => r[0]),
  ]);

  const boxes = aggregateVatGstReturnBoxes(txRows, adjRows);
  const returnNumber = `VATRET-${period.periodKey}-${String((countRow?.c ?? 0) + 1).padStart(2, "0")}`;

  return withTransaction(async (tx) => {
    await tx
      .update(taxPeriods)
      .set({ status: "IN_PREPARATION", updatedAt: new Date() })
      .where(eq(taxPeriods.id, period.id));

    const [created] = await tx
      .insert(taxReturns)
      .values({
        companyId: params.companyId,
        returnNumber,
        jurisdictionId: period.jurisdictionId,
        taxPeriodId: period.id,
        status: "DRAFT",
        ...boxes,
        boxBreakdown: {
          transactionCount: txRows.length,
          adjustmentCount: adjRows.length,
          periodStart: period.startDate,
          periodEnd: period.endDate,
          filingDisclaimer: "Prepared internal return snapshot — not officially filed with any government portal.",
        },
        preparedByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "tax.return_prepared",
        targetType: "tax_return",
        targetId: created.id,
        metadata: { returnNumber, netTaxPayable: created.netTaxPayable },
      },
      tx
    );

    return created;
  });
}

export async function transitionVatGstReturn(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  returnId: string;
  action: "review" | "approve" | "finalize";
  reviewerNotes?: string | null;
}) {
  const db = getDb();
  const [ret] = await db
    .select()
    .from(taxReturns)
    .where(and(eq(taxReturns.id, params.returnId), eq(taxReturns.companyId, params.companyId)));
  if (!ret) throw new NotFoundError("Tax return not found.");

  const target: TaxReturnStatus =
    params.action === "review"
      ? "UNDER_REVIEW"
      : params.action === "approve"
        ? "APPROVED"
        : "FINALIZED";

  assertValidTaxReturnTransition(ret.status as TaxReturnStatus, target);

  if (params.action === "approve" && ret.preparedByUserId === params.actorUserId) {
    throw new ConflictError("Separation of duties: preparer cannot approve their own VAT/GST return.");
  }

  if (params.action === "finalize") {
    const [dup] = await db
      .select()
      .from(taxReturns)
      .where(
        and(
          eq(taxReturns.companyId, params.companyId),
          eq(taxReturns.jurisdictionId, ret.jurisdictionId),
          eq(taxReturns.taxPeriodId, ret.taxPeriodId),
          eq(taxReturns.status, "FINALIZED")
        )
      );
    if (dup) {
      throw new ConflictError("A FINALIZED return already exists for this jurisdiction and tax period.");
    }
  }

  return withTransaction(async (tx) => {
    const [updated] = await tx
      .update(taxReturns)
      .set({
        status: target,
        ...(params.reviewerNotes !== undefined ? { reviewerNotes: params.reviewerNotes } : {}),
        ...(params.action === "approve" ? { approvedByUserId: params.actorUserId } : {}),
        ...(params.action === "finalize"
          ? { finalizedByUserId: params.actorUserId, finalizedAt: new Date() }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(taxReturns.id, ret.id))
      .returning();

    if (params.action === "finalize") {
      await tx
        .update(taxPeriods)
        .set({
          status: "FINALIZED",
          finalizedByUserId: params.actorUserId,
          finalizedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(taxPeriods.id, ret.taxPeriodId));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: `tax.return_${params.action}`,
        targetType: "tax_return",
        targetId: updated.id,
        metadata: { returnNumber: updated.returnNumber, status: target },
      },
      tx
    );

    return updated;
  });
}

export async function getTaxGlReconciliation(companyId: string) {
  await syncPostedTaxRegister(companyId);
  const db = getDb();

  const [txRows, adjRows, whtRows, [sSettings], [pSettings], jurs] = await Promise.all([
    db.select().from(taxTransactions).where(eq(taxTransactions.companyId, companyId)),
    db
      .select()
      .from(taxAdjustments)
      .where(and(eq(taxAdjustments.companyId, companyId), eq(taxAdjustments.status, "POSTED"))),
    db
      .select()
      .from(withholdingTaxTransactions)
      .where(eq(withholdingTaxTransactions.companyId, companyId)),
    db.select().from(salesSettings).where(eq(salesSettings.companyId, companyId)),
    db.select().from(purchaseSettings).where(eq(purchaseSettings.companyId, companyId)),
    db.select().from(taxJurisdictions).where(eq(taxJurisdictions.companyId, companyId)),
  ]);

  const boxes = aggregateVatGstReturnBoxes(txRows, adjRows);
  const registerNetLiability = toDecimal(boxes.outputTaxAmount)
    .minus(toDecimal(boxes.recoverableInputTax))
    .plus(toDecimal(boxes.adjustmentsAmount));

  const whtOutstanding = whtRows
    .filter((w) => w.direction === "PAYABLE" && w.status === "DEDUCTED")
    .reduce(
      (s, w) => s.plus(toDecimal(w.withheldAmount).minus(toDecimal(w.settledAmount))),
      toDecimal(0)
    );

  const outputAccIds = new Set<string>();
  const inputAccIds = new Set<string>();
  if (sSettings?.defaultTaxPayableAccountId) outputAccIds.add(sSettings.defaultTaxPayableAccountId);
  if (pSettings?.defaultInputTaxAccountId) inputAccIds.add(pSettings.defaultInputTaxAccountId);
  for (const j of jurs) {
    if (j.outputTaxAccountId) outputAccIds.add(j.outputTaxAccountId);
    if (j.inputTaxAccountId) inputAccIds.add(j.inputTaxAccountId);
  }

  const allTaxAccIds = Array.from(new Set([...outputAccIds, ...inputAccIds]));
  let glOutputLiability = toDecimal(0);
  let glInputAsset = toDecimal(0);

  if (allTaxAccIds.length > 0) {
    const [accRows, glSums] = await Promise.all([
      db
        .select()
        .from(accounts)
        .where(and(eq(accounts.companyId, companyId), inArray(accounts.id, allTaxAccIds))),
      db
        .select({
          accountId: journalLines.accountId,
          debits: sql<string>`COALESCE(SUM(${journalLines.debitAmount}), 0)`,
          credits: sql<string>`COALESCE(SUM(${journalLines.creditAmount}), 0)`,
        })
        .from(journalLines)
        .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
        .where(
          and(
            eq(journalEntries.companyId, companyId),
            inArray(journalEntries.status, ["POSTED", "REVERSED"]),
            inArray(journalLines.accountId, allTaxAccIds)
          )
        )
        .groupBy(journalLines.accountId),
    ]);

    const sumMap = new Map(glSums.map((g) => [g.accountId, g]));
    for (const acc of accRows) {
      const g = sumMap.get(acc.id);
      const deb = toDecimal(g?.debits ?? 0);
      const cred = toDecimal(g?.credits ?? 0);
      if (outputAccIds.has(acc.id)) {
        glOutputLiability = glOutputLiability.plus(cred.minus(deb));
      } else if (inputAccIds.has(acc.id)) {
        glInputAsset = glInputAsset.plus(deb.minus(cred));
      }
    }
  }

  const glNetTaxPosition = glOutputLiability.minus(glInputAsset);
  const difference = registerNetLiability.minus(glNetTaxPosition);

  return {
    asOfDate: new Date().toISOString().slice(0, 10),
    boxes,
    registerNetLiability: toFixedMoney4(registerNetLiability),
    glOutputLiability: toFixedMoney4(glOutputLiability),
    glInputAsset: toFixedMoney4(glInputAsset),
    glNetTaxPosition: toFixedMoney4(glNetTaxPosition),
    difference: toFixedMoney4(difference),
    isReconciled: difference.abs().lte(toDecimal("0.01")),
    withholdingPayableOutstanding: toFixedMoney4(whtOutstanding),
    transactionCount: txRows.length,
    adjustmentCount: adjRows.length,
  };
}

export async function renderVatReturnPdfBytes(params: {
  companyId: string;
  companyName: string;
  returnId: string;
}): Promise<{ filename: string; bytes: Uint8Array }> {
  const [ret] = await getDb()
    .select()
    .from(taxReturns)
    .where(and(eq(taxReturns.id, params.returnId), eq(taxReturns.companyId, params.companyId)));
  if (!ret) throw new NotFoundError("Tax return not found.");

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 15, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText("VAT / GST RETURN SUMMARY", { x: 345, y, size: 14, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 24;
  page.drawText("INTERNAL PREPARATION SNAPSHOT — NOT OFFICIALLY FILED WITH TAX AUTHORITY", {
    x: 50,
    y,
    size: 8,
    font: bold,
    color: rgb(0.55, 0.25, 0.1),
  });
  y -= 24;

  page.drawText(`Return #: ${ret.returnNumber}`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Status: ${ret.status}`, { x: 380, y, size: 10, font: bold });
  y -= 28;

  const rows: Array<[string, string]> = [
    ["1. Standard-Rated Sales (Net)", ret.standardRatedSales],
    ["2. Zero-Rated Sales", ret.zeroRatedSales],
    ["3. Exempt Sales", ret.exemptSales],
    ["4. Out-of-Scope Sales", ret.outOfScopeSales],
    ["5. Output Tax Collected", ret.outputTaxAmount],
    ["6. Standard-Rated Purchases (Net)", ret.standardRatedPurchases],
    ["7. Recoverable Input Tax", ret.recoverableInputTax],
    ["8. Non-Recoverable Input Tax", ret.nonRecoverableInputTax],
    ["9. Approved Tax Adjustments", ret.adjustmentsAmount],
    ["10. Net Tax Payable", ret.netTaxPayable],
    ["11. Net Tax Recoverable", ret.netTaxRecoverable],
  ];

  for (const [label, val] of rows) {
    page.drawText(label, { x: 50, y, size: 10, font });
    page.drawText(Number(val).toFixed(2), { x: 450, y, size: 10, font: bold });
    y -= 20;
  }

  const bytes = await pdf.save();
  return { filename: `${ret.returnNumber}.pdf`, bytes };
}

export async function listTaxAdjustments(companyId: string) {
  return getDb()
    .select()
    .from(taxAdjustments)
    .where(eq(taxAdjustments.companyId, companyId))
    .orderBy(asc(taxAdjustments.adjustmentNumber));
}
