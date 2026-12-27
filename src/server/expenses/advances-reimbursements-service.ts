import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "@/lib/db";
import {
  accounts,
  budgetLines,
  budgets,
  employeeAdvanceSettlements,
  employeeAdvances,
  employeeExpenseProfiles,
  expenseCategories,
  expenseClaimLines,
  expenseClaims,
  expenseReimbursementAllocations,
  expenseReimbursements,
  journalEntries,
  journalLines,
  type EmployeeAdvanceStatus,
  type PaymentMethod,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";
import { assertValidEmployeeAdvanceTransition } from "./engine";
import {
  allocateNextExpenseDocumentNumber,
  getEmployeeProfileForUser,
  getOrInitExpenseSettings,
} from "./master-storage-service";

async function validateCompanyCashBankAccount(companyId: string, cashBankAccountId: string) {
  const [acc] = await getDb()
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, cashBankAccountId), eq(accounts.companyId, companyId)));
  if (!acc || acc.status !== "ACTIVE" || !acc.isPostable || acc.category !== "ASSET") {
    throw new ValidationError(
      "Selected Cash/Bank account must be an active, postable ASSET account in this company."
    );
  }
  return acc;
}

export async function listEmployeeAdvances(params: {
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  employeeProfileId?: string;
  status?: string;
}) {
  const conds = [eq(employeeAdvances.companyId, params.companyId)];
  if (!params.canViewAll) {
    const myProfile = await getEmployeeProfileForUser(params.companyId, params.actorUserId);
    if (!myProfile) return [];
    conds.push(eq(employeeAdvances.employeeProfileId, myProfile.id));
  } else if (params.employeeProfileId) {
    conds.push(eq(employeeAdvances.employeeProfileId, params.employeeProfileId));
  }
  if (params.status) conds.push(eq(employeeAdvances.status, params.status));

  return getDb()
    .select({
      advance: employeeAdvances,
      employeeName: employeeExpenseProfiles.displayName,
      employeeNumber: employeeExpenseProfiles.employeeNumber,
    })
    .from(employeeAdvances)
    .innerJoin(
      employeeExpenseProfiles,
      eq(employeeAdvances.employeeProfileId, employeeExpenseProfiles.id)
    )
    .where(and(...conds))
    .orderBy(desc(employeeAdvances.requestDate), desc(employeeAdvances.createdAt));
}

export async function createEmployeeAdvanceRequest(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canManageForOthers: boolean;
  employeeProfileId?: string | null;
  requestDate: string;
  expectedSettlementDate?: string | null;
  businessPurpose: string;
  requestedAmount: string | number;
  submitImmediately?: boolean;
}) {
  const amt = toDecimal(params.requestedAmount);
  if (amt.lte(0)) throw new ValidationError("Advance requested amount must be greater than zero.");

  const db = getDb();
  const emp = params.employeeProfileId
    ? (
        await db
          .select()
          .from(employeeExpenseProfiles)
          .where(
            and(
              eq(employeeExpenseProfiles.id, params.employeeProfileId),
              eq(employeeExpenseProfiles.companyId, params.companyId)
            )
          )
      )[0]
    : await getEmployeeProfileForUser(params.companyId, params.actorUserId);

  if (!emp || emp.status !== "ACTIVE") {
    throw new ValidationError("Active employee expense profile not found.");
  }
  if (!params.canManageForOthers && emp.userId !== params.actorUserId) {
    throw new AuthorizationError("You can only request advances for your own employee profile.");
  }

  return withTransaction(async (tx) => {
    const advanceNumber = await allocateNextExpenseDocumentNumber(tx, params.companyId, "ADVANCE");
    const status: EmployeeAdvanceStatus = params.submitImmediately ? "SUBMITTED" : "DRAFT";

    const [created] = await tx
      .insert(employeeAdvances)
      .values({
        companyId: params.companyId,
        advanceNumber,
        employeeProfileId: emp.id,
        requestDate: params.requestDate,
        expectedSettlementDate: params.expectedSettlementDate ?? null,
        businessPurpose: params.businessPurpose.trim(),
        currencyCode: emp.defaultCurrency,
        requestedAmount: toFixedMoney4(amt),
        status,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.advance_created",
        targetType: "employee_advance",
        targetId: created.id,
        metadata: { advanceNumber: created.advanceNumber, requestedAmount: created.requestedAmount },
      },
      tx
    );

    return created;
  });
}

export async function reviewEmployeeAdvance(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  advanceId: string;
  action: "submit" | "approve" | "reject" | "cancel";
  approvedAmount?: string | number | null;
  reason?: string | null;
}) {
  const db = getDb();
  const [adv] = await db
    .select()
    .from(employeeAdvances)
    .where(
      and(
        eq(employeeAdvances.id, params.advanceId),
        eq(employeeAdvances.companyId, params.companyId)
      )
    );
  if (!adv) throw new NotFoundError("Employee advance not found.");

  if (params.action === "submit") {
    assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, "SUBMITTED");
    const [updated] = await db
      .update(employeeAdvances)
      .set({ status: "SUBMITTED", updatedAt: new Date() })
      .where(eq(employeeAdvances.id, adv.id))
      .returning();
    return updated;
  }

  if (params.action === "cancel") {
    if (adv.journalEntryId && !adv.reversalJournalEntryId) {
      throw new ConflictError("Disbursed advances cannot be cancelled without authorized reversal.");
    }
    assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, "CANCELLED");
    const [updated] = await db
      .update(employeeAdvances)
      .set({ status: "CANCELLED", updatedAt: new Date() })
      .where(eq(employeeAdvances.id, adv.id))
      .returning();
    return updated;
  }

  const [emp, settings] = await Promise.all([
    db
      .select()
      .from(employeeExpenseProfiles)
      .where(eq(employeeExpenseProfiles.id, adv.employeeProfileId))
      .then((r) => r[0]),
    getOrInitExpenseSettings(params.companyId),
  ]);

  if (
    !settings.allowSelfApproval &&
    (adv.createdByUserId === params.actorUserId || emp?.userId === params.actorUserId)
  ) {
    throw new ConflictError("Separation of duties: employees cannot approve or reject their own cash advance.");
  }

  if (params.action === "reject") {
    if (!params.reason || params.reason.trim().length < 3) {
      throw new ValidationError("Rejection reason is mandatory.");
    }
    assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, "REJECTED");
    const [updated] = await db
      .update(employeeAdvances)
      .set({
        status: "REJECTED",
        rejectionReason: params.reason.trim(),
        updatedAt: new Date(),
      })
      .where(eq(employeeAdvances.id, adv.id))
      .returning();
    return updated;
  }

  const approvedAmt =
    params.approvedAmount != null ? toDecimal(params.approvedAmount) : toDecimal(adv.requestedAmount);
  if (approvedAmt.lte(0) || approvedAmt.gt(toDecimal(adv.requestedAmount))) {
    throw new ValidationError("Approved advance amount must be > 0 and <= requested amount.");
  }

  assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, "APPROVED");
  const [updated] = await db
    .update(employeeAdvances)
    .set({
      status: "APPROVED",
      approvedAmount: toFixedMoney4(approvedAmt),
      approvedByUserId: params.actorUserId,
      updatedAt: new Date(),
    })
    .where(eq(employeeAdvances.id, adv.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.advance_approved",
    targetType: "employee_advance",
    targetId: updated.id,
    metadata: { advanceNumber: updated.advanceNumber, approvedAmount: updated.approvedAmount },
  });

  return updated;
}

/**
 * Disburses an approved employee advance as a Balance Sheet ASSET (Dr Employee Advance / Cr Cash-Bank).
 * Never posts an income-statement expense before an expense claim is approved and posted.
 */
export async function disburseEmployeeAdvance(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  advanceId: string;
  cashBankAccountId: string;
  disbursementDate: string;
  paymentReference?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(employeeAdvances)
    .where(
      and(
        eq(employeeAdvances.companyId, params.companyId),
        eq(employeeAdvances.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [adv] = await db
    .select()
    .from(employeeAdvances)
    .where(
      and(
        eq(employeeAdvances.id, params.advanceId),
        eq(employeeAdvances.companyId, params.companyId)
      )
    );
  if (!adv) throw new NotFoundError("Employee advance not found.");
  if (adv.journalEntryId || adv.status === "DISBURSED") {
    throw new ConflictError("Employee advance has already been disbursed.");
  }

  assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, "DISBURSED");

  const [settings, cashAcc] = await Promise.all([
    getOrInitExpenseSettings(params.companyId),
    validateCompanyCashBankAccount(params.companyId, params.cashBankAccountId),
  ]);
  if (!settings.defaultEmployeeAdvanceAccountId) {
    throw new ValidationError(
      "Default Employee Advance Asset account must be configured in Expense Settings before disbursement."
    );
  }

  const disburseAmt = toFixedMoney4(adv.approvedAmount);
  const postedEntry = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `emp-adv-disb-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.disbursementDate,
      referenceNumber: adv.advanceNumber,
      description: `Employee Cash Advance Disbursement ${adv.advanceNumber}: ${adv.businessPurpose}`,
      sourceType: "SYSTEM",
      sourceId: adv.id,
      currencyCode: adv.currencyCode,
      lines: [
        {
          accountId: settings.defaultEmployeeAdvanceAccountId,
          description: `Employee Advance Asset — ${adv.advanceNumber}`,
          debitAmount: disburseAmt,
          creditAmount: "0.0000",
        },
        {
          accountId: cashAcc.id,
          description: `Advance Disbursement — ${adv.advanceNumber}`,
          debitAmount: "0.0000",
          creditAmount: disburseAmt,
        },
      ],
    },
  });

  const [updated] = await db
    .update(employeeAdvances)
    .set({
      status: "DISBURSED",
      disbursedAmount: disburseAmt,
      outstandingBalance: disburseAmt,
      cashBankAccountId: cashAcc.id,
      disbursementDate: params.disbursementDate,
      paymentReference: params.paymentReference?.trim() ?? null,
      journalEntryId: postedEntry.id,
      disbursedByUserId: params.actorUserId,
      idempotencyKey: params.idempotencyKey,
      updatedAt: new Date(),
    })
    .where(eq(employeeAdvances.id, adv.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.advance_disbursed",
    targetType: "employee_advance",
    targetId: updated.id,
    metadata: { advanceNumber: updated.advanceNumber, disbursedAmount: disburseAmt },
  });

  return updated;
}

export async function settleEmployeeAdvance(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  advanceId: string;
  settlementType: "CLAIM_SETTLEMENT" | "CASH_RETURN";
  claimId?: string | null;
  cashBankAccountId?: string | null;
  settlementDate: string;
  amount: string | number;
  notes?: string | null;
  idempotencyKey: string;
}) {
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) throw new ValidationError("Settlement amount must be greater than zero.");

  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(employeeAdvanceSettlements)
    .where(
      and(
        eq(employeeAdvanceSettlements.companyId, params.companyId),
        eq(employeeAdvanceSettlements.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [adv, settings] = await Promise.all([
    db
      .select()
      .from(employeeAdvances)
      .where(
        and(
          eq(employeeAdvances.id, params.advanceId),
          eq(employeeAdvances.companyId, params.companyId)
        )
      )
      .then((r) => r[0]),
    getOrInitExpenseSettings(params.companyId),
  ]);

  if (!adv) throw new NotFoundError("Employee advance not found.");
  if (adv.status !== "DISBURSED" && adv.status !== "PARTIALLY_SETTLED") {
    throw new ConflictError(`Advance ${adv.advanceNumber} is not eligible for settlement (${adv.status}).`);
  }
  if (!settings.defaultEmployeeAdvanceAccountId) {
    throw new ValidationError("Default Employee Advance account is not configured.");
  }

  const advOut = toDecimal(adv.outstandingBalance);
  if (amt.gt(advOut)) {
    throw new ValidationError(
      `Settlement amount (${toFixedMoney4(amt)}) exceeds advance outstanding balance (${toFixedMoney4(advOut)}).`
    );
  }

  let debitAccountId: string;
  let targetClaim: typeof expenseClaims.$inferSelect | null = null;

  if (params.settlementType === "CLAIM_SETTLEMENT") {
    if (!params.claimId) throw new ValidationError("claimId is required for CLAIM_SETTLEMENT.");
    if (!settings.defaultReimbursementLiabilityAccountId) {
      throw new ValidationError("Default Employee Reimbursement Liability account is not configured.");
    }
    const [cl] = await db
      .select()
      .from(expenseClaims)
      .where(
        and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
      );
    if (!cl) throw new NotFoundError("Expense claim not found.");
    if (cl.employeeProfileId !== adv.employeeProfileId) {
      throw new ValidationError("Advance and expense claim must belong to the same employee.");
    }
    if (cl.status !== "POSTED" && cl.status !== "REIMBURSEMENT_PENDING") {
      throw new ConflictError("Expense claim must be approved and posted before settling against an advance.");
    }
    if (amt.gt(toDecimal(cl.reimbursableBalance))) {
      throw new ValidationError(
        `Settlement amount (${toFixedMoney4(amt)}) exceeds claim reimbursable balance (${cl.reimbursableBalance}).`
      );
    }
    targetClaim = cl;
    debitAccountId = settings.defaultReimbursementLiabilityAccountId;
  } else {
    if (!params.cashBankAccountId) {
      throw new ValidationError("cashBankAccountId is required for unused advance CASH_RETURN.");
    }
    const cashAcc = await validateCompanyCashBankAccount(params.companyId, params.cashBankAccountId);
    debitAccountId = cashAcc.id;
  }

  const amtFixed = toFixedMoney4(amt);
  const postedEntry = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `emp-adv-settle-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.settlementDate,
      referenceNumber: adv.advanceNumber,
      description:
        params.settlementType === "CLAIM_SETTLEMENT"
          ? `Advance Settlement ${adv.advanceNumber} -> ${targetClaim!.claimNumber}`
          : `Unused Employee Advance Cash Return ${adv.advanceNumber}`,
      sourceType: "SYSTEM",
      sourceId: adv.id,
      currencyCode: adv.currencyCode,
      lines: [
        {
          accountId: debitAccountId,
          description:
            params.settlementType === "CLAIM_SETTLEMENT"
              ? `Liability offset against ${adv.advanceNumber}`
              : `Cash returned for ${adv.advanceNumber}`,
          debitAmount: amtFixed,
          creditAmount: "0.0000",
        },
        {
          accountId: settings.defaultEmployeeAdvanceAccountId,
          description: `Employee Advance Reduction — ${adv.advanceNumber}`,
          debitAmount: "0.0000",
          creditAmount: amtFixed,
        },
      ],
    },
  });

  return withTransaction(async (tx) => {
    const newAdvOut = advOut.minus(amt);
    const nextAdvStatus: EmployeeAdvanceStatus = newAdvOut.isZero()
      ? "SETTLED"
      : "PARTIALLY_SETTLED";
    assertValidEmployeeAdvanceTransition(adv.status as EmployeeAdvanceStatus, nextAdvStatus);

    await tx
      .update(employeeAdvances)
      .set({
        status: nextAdvStatus,
        settledAmount:
          params.settlementType === "CLAIM_SETTLEMENT"
            ? toFixedMoney4(toDecimal(adv.settledAmount).plus(amt))
            : adv.settledAmount,
        returnedAmount:
          params.settlementType === "CASH_RETURN"
            ? toFixedMoney4(toDecimal(adv.returnedAmount).plus(amt))
            : adv.returnedAmount,
        outstandingBalance: toFixedMoney4(newAdvOut),
        updatedAt: new Date(),
      })
      .where(eq(employeeAdvances.id, adv.id));

    if (targetClaim) {
      const newClaimBal = toDecimal(targetClaim.reimbursableBalance).minus(amt);
      await tx
        .update(expenseClaims)
        .set({
          settledViaAdvanceAmount: toFixedMoney4(
            toDecimal(targetClaim.settledViaAdvanceAmount).plus(amt)
          ),
          reimbursableBalance: toFixedMoney4(newClaimBal),
          status: newClaimBal.isZero() ? "REIMBURSED" : "REIMBURSEMENT_PENDING",
          updatedAt: new Date(),
        })
        .where(eq(expenseClaims.id, targetClaim.id));
    }

    const [settlement] = await tx
      .insert(employeeAdvanceSettlements)
      .values({
        companyId: params.companyId,
        advanceId: adv.id,
        claimId: targetClaim?.id ?? null,
        settlementType: params.settlementType,
        settlementDate: params.settlementDate,
        amount: amtFixed,
        cashBankAccountId: params.cashBankAccountId ?? null,
        journalEntryId: postedEntry.id,
        notes: params.notes?.trim() ?? null,
        idempotencyKey: params.idempotencyKey,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.advance_settled",
        targetType: "employee_advance_settlement",
        targetId: settlement.id,
        metadata: {
          advanceNumber: adv.advanceNumber,
          settlementType: params.settlementType,
          amount: amtFixed,
        },
      },
      tx
    );

    return settlement;
  });
}

export async function listExpenseReimbursements(params: {
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
}) {
  const conds = [eq(expenseReimbursements.companyId, params.companyId)];
  if (!params.canViewAll) {
    const myProfile = await getEmployeeProfileForUser(params.companyId, params.actorUserId);
    if (!myProfile) return [];
    conds.push(eq(expenseReimbursements.employeeProfileId, myProfile.id));
  }

  return getDb()
    .select({
      reimbursement: expenseReimbursements,
      employeeName: employeeExpenseProfiles.displayName,
      employeeNumber: employeeExpenseProfiles.employeeNumber,
    })
    .from(expenseReimbursements)
    .innerJoin(
      employeeExpenseProfiles,
      eq(expenseReimbursements.employeeProfileId, employeeExpenseProfiles.id)
    )
    .where(and(...conds))
    .orderBy(desc(expenseReimbursements.paymentDate), desc(expenseReimbursements.createdAt));
}

/**
 * Processes full, partial, or multi-claim employee reimbursement payment.
 * Reimburses ONLY posted claim balances, prevents overpayment via FOR UPDATE row locks,
 * and posts Dr Employee Reimbursement Liability / Cr Cash-Bank via AccountingPostingService.
 */
export async function processExpenseReimbursement(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  employeeProfileId: string;
  paymentDate: string;
  paymentMethod?: PaymentMethod;
  cashBankAccountId: string;
  paymentReference?: string | null;
  notes?: string | null;
  allocations: Array<{ claimId: string; amount: string | number }>;
  idempotencyKey: string;
}) {
  if (!params.allocations.length) {
    throw new ValidationError("At least one posted expense claim allocation is required.");
  }

  const db = getDb();
  const [existingIdem] = await db
    .select()
    .from(expenseReimbursements)
    .where(
      and(
        eq(expenseReimbursements.companyId, params.companyId),
        eq(expenseReimbursements.idempotencyKey, params.idempotencyKey)
      )
    );
  if (existingIdem) return existingIdem;

  const [settings, cashAcc, [emp]] = await Promise.all([
    getOrInitExpenseSettings(params.companyId),
    validateCompanyCashBankAccount(params.companyId, params.cashBankAccountId),
    db
      .select()
      .from(employeeExpenseProfiles)
      .where(
        and(
          eq(employeeExpenseProfiles.id, params.employeeProfileId),
          eq(employeeExpenseProfiles.companyId, params.companyId)
        )
      ),
  ]);

  if (!emp) throw new ValidationError("Employee profile not found in this company.");
  if (!settings.defaultReimbursementLiabilityAccountId) {
    throw new ValidationError(
      "Default Employee Reimbursement Liability account must be configured in Expense Settings."
    );
  }

  // Merge duplicate claimIds defensively
  const allocByClaim = new Map<string, ReturnType<typeof toDecimal>>();
  let totalPayment = toDecimal(0);
  for (const a of params.allocations) {
    const amt = toDecimal(a.amount);
    if (amt.lte(0)) throw new ValidationError("Allocation amount must be greater than zero.");
    allocByClaim.set(a.claimId, (allocByClaim.get(a.claimId) ?? toDecimal(0)).plus(amt));
    totalPayment = totalPayment.plus(amt);
  }

  const claimIds = Array.from(allocByClaim.keys());

  // Validate claims prior to posting GL
  const claimsToPay = await db
    .select()
    .from(expenseClaims)
    .where(
      and(eq(expenseClaims.companyId, params.companyId), inArray(expenseClaims.id, claimIds))
    );
  if (claimsToPay.length !== claimIds.length) {
    throw new NotFoundError("One or more expense claims were not found.");
  }

  for (const cl of claimsToPay) {
    if (cl.employeeProfileId !== emp.id) {
      throw new ValidationError(`Claim ${cl.claimNumber} does not belong to ${emp.displayName}.`);
    }
    if (cl.status !== "POSTED" && cl.status !== "REIMBURSEMENT_PENDING") {
      throw new ConflictError(
        `Claim ${cl.claimNumber} (${cl.status}) must be approved and posted before reimbursement.`
      );
    }
    const reqAmt = allocByClaim.get(cl.id)!;
    if (reqAmt.gt(toDecimal(cl.reimbursableBalance))) {
      throw new ConflictError(
        `Reimbursement allocation (${toFixedMoney4(reqAmt)}) exceeds remaining reimbursable balance (${cl.reimbursableBalance}) on ${cl.claimNumber}.`
      );
    }
  }

  const totalFixed = toFixedMoney4(totalPayment);
  const postedEntry = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `exp-reimb-post-${params.idempotencyKey}`,
    directInput: {
      transactionDate: params.paymentDate,
      referenceNumber: params.paymentReference ?? `REIMB-${emp.employeeNumber}`,
      description: `Employee Expense Reimbursement — ${emp.displayName} (${claimsToPay.map((c) => c.claimNumber).join(", ")})`,
      sourceType: "SYSTEM",
      currencyCode: emp.defaultCurrency,
      lines: [
        {
          accountId: settings.defaultReimbursementLiabilityAccountId,
          description: `Employee Reimbursement Settlement — ${emp.displayName}`,
          debitAmount: totalFixed,
          creditAmount: "0.0000",
        },
        {
          accountId: cashAcc.id,
          description: `Reimbursement Disbursement — ${emp.displayName}`,
          debitAmount: "0.0000",
          creditAmount: totalFixed,
        },
      ],
    },
  });

  return withTransaction(async (tx) => {
    const reimbursementNumber = await allocateNextExpenseDocumentNumber(
      tx,
      params.companyId,
      "REIMBURSEMENT"
    );

    const [reimb] = await tx
      .insert(expenseReimbursements)
      .values({
        companyId: params.companyId,
        reimbursementNumber,
        employeeProfileId: emp.id,
        paymentDate: params.paymentDate,
        paymentMethod: params.paymentMethod ?? "BANK_TRANSFER",
        cashBankAccountId: cashAcc.id,
        currencyCode: emp.defaultCurrency,
        totalAmount: totalFixed,
        paymentReference: params.paymentReference?.trim() ?? null,
        notes: params.notes?.trim() ?? null,
        status: "POSTED",
        journalEntryId: postedEntry.id,
        idempotencyKey: params.idempotencyKey,
        createdByUserId: params.actorUserId,
      })
      .returning();

    for (const cl of claimsToPay) {
      // Lock claim row inside transaction to prevent concurrent overpayment
      const [locked] = await tx
        .select()
        .from(expenseClaims)
        .where(eq(expenseClaims.id, cl.id))
        .for("update");
      const reqAmt = allocByClaim.get(cl.id)!;
      const rem = toDecimal(locked.reimbursableBalance);
      if (reqAmt.gt(rem)) {
        throw new ConflictError(`Concurrent overpayment prevented on ${locked.claimNumber}.`);
      }
      const nextBal = rem.minus(reqAmt);

      await tx.insert(expenseReimbursementAllocations).values({
        companyId: params.companyId,
        reimbursementId: reimb.id,
        claimId: cl.id,
        allocatedAmount: toFixedMoney4(reqAmt),
        status: "ACTIVE",
      });

      await tx
        .update(expenseClaims)
        .set({
          reimbursedAmount: toFixedMoney4(toDecimal(locked.reimbursedAmount).plus(reqAmt)),
          reimbursableBalance: toFixedMoney4(nextBal),
          status: nextBal.isZero() ? "REIMBURSED" : "REIMBURSEMENT_PENDING",
          updatedAt: new Date(),
        })
        .where(eq(expenseClaims.id, cl.id));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.reimbursement_processed",
        targetType: "expense_reimbursement",
        targetId: reimb.id,
        metadata: {
          reimbursementNumber: reimb.reimbursementNumber,
          totalAmount: reimb.totalAmount,
          claimCount: claimsToPay.length,
        },
      },
      tx
    );

    return reimb;
  });
}

export async function reverseExpenseReimbursement(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  reimbursementId: string;
  reversalDate: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [reimb] = await db
    .select()
    .from(expenseReimbursements)
    .where(
      and(
        eq(expenseReimbursements.id, params.reimbursementId),
        eq(expenseReimbursements.companyId, params.companyId)
      )
    );
  if (!reimb) throw new NotFoundError("Expense reimbursement not found.");
  if (reimb.status === "REVERSED") return reimb;
  if (!reimb.journalEntryId) {
    throw new ValidationError("Reimbursement has no linked journal entry.");
  }

  const reversal = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: reimb.journalEntryId,
    reversalDate: params.reversalDate,
    reversalReason: params.reason,
    idempotencyKey: `exp-reimb-rev-${params.idempotencyKey}`,
  });

  const allocs = await db
    .select()
    .from(expenseReimbursementAllocations)
    .where(
      and(
        eq(expenseReimbursementAllocations.reimbursementId, reimb.id),
        eq(expenseReimbursementAllocations.status, "ACTIVE")
      )
    );

  return withTransaction(async (tx) => {
    for (const al of allocs) {
      const [locked] = await tx
        .select()
        .from(expenseClaims)
        .where(eq(expenseClaims.id, al.claimId))
        .for("update");
      const amt = toDecimal(al.allocatedAmount);

      await tx
        .update(expenseClaims)
        .set({
          reimbursedAmount: toFixedMoney4(toDecimal(locked.reimbursedAmount).minus(amt)),
          reimbursableBalance: toFixedMoney4(toDecimal(locked.reimbursableBalance).plus(amt)),
          status: "REIMBURSEMENT_PENDING",
          updatedAt: new Date(),
        })
        .where(eq(expenseClaims.id, locked.id));

      await tx
        .update(expenseReimbursementAllocations)
        .set({ status: "REVERSED" })
        .where(eq(expenseReimbursementAllocations.id, al.id));
    }

    const [updated] = await tx
      .update(expenseReimbursements)
      .set({
        status: "REVERSED",
        reversalJournalEntryId: reversal.id,
        reversalReason: params.reason.trim(),
        updatedAt: new Date(),
      })
      .where(eq(expenseReimbursements.id, reimb.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.reimbursement_reversed",
        targetType: "expense_reimbursement",
        targetId: updated.id,
        metadata: { reimbursementNumber: updated.reimbursementNumber, reason: params.reason },
      },
      tx
    );

    return updated;
  });
}

export async function getExpenseManagementReports(params: {
  companyId: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const claimConds = [eq(expenseClaims.companyId, params.companyId)];
  if (params.startDate) claimConds.push(gte(expenseClaims.claimDate, params.startDate));
  if (params.endDate) claimConds.push(lte(expenseClaims.claimDate, params.endDate));

  const [
    settings,
    claimsRows,
    claimLinesRows,
    advancesRows,
    settlementsRows,
    reimbursementsRows,
    publishedBudgets,
  ] = await Promise.all([
    getOrInitExpenseSettings(params.companyId),
    db
      .select({
        claim: expenseClaims,
        employeeName: employeeExpenseProfiles.displayName,
        employeeNumber: employeeExpenseProfiles.employeeNumber,
      })
      .from(expenseClaims)
      .innerJoin(
        employeeExpenseProfiles,
        eq(expenseClaims.employeeProfileId, employeeExpenseProfiles.id)
      )
      .where(and(...claimConds))
      .orderBy(desc(expenseClaims.claimDate)),
    db
      .select({
        line: expenseClaimLines,
        claimStatus: expenseClaims.status,
        departmentCode: expenseClaims.departmentCode,
        categoryName: expenseCategories.name,
        categoryCode: expenseCategories.code,
      })
      .from(expenseClaimLines)
      .innerJoin(expenseClaims, eq(expenseClaimLines.claimId, expenseClaims.id))
      .innerJoin(expenseCategories, eq(expenseClaimLines.categoryId, expenseCategories.id))
      .where(and(...claimConds)),
    db
      .select({
        advance: employeeAdvances,
        employeeName: employeeExpenseProfiles.displayName,
        employeeNumber: employeeExpenseProfiles.employeeNumber,
      })
      .from(employeeAdvances)
      .innerJoin(
        employeeExpenseProfiles,
        eq(employeeAdvances.employeeProfileId, employeeExpenseProfiles.id)
      )
      .where(eq(employeeAdvances.companyId, params.companyId)),
    db
      .select()
      .from(employeeAdvanceSettlements)
      .where(eq(employeeAdvanceSettlements.companyId, params.companyId))
      .orderBy(desc(employeeAdvanceSettlements.settlementDate)),
    db
      .select()
      .from(expenseReimbursements)
      .where(eq(expenseReimbursements.companyId, params.companyId))
      .orderBy(desc(expenseReimbursements.paymentDate)),
    db
      .select()
      .from(budgets)
      .where(and(eq(budgets.companyId, params.companyId), eq(budgets.status, "PUBLISHED"))),
  ]);

  const today = new Date().toISOString().slice(0, 10);

  let pendingApprovalAmount = toDecimal(0);
  let approvedUnpostedCommitment = toDecimal(0);
  let postedExpenseTotal = toDecimal(0);
  let outstandingReimbursementTotal = toDecimal(0);
  let recoverableInputTaxOnExpenses = toDecimal(0);

  const byEmployee = new Map<string, { employeeNumber: string; employeeName: string; claimed: Decimal; posted: Decimal; outstandingReimb: Decimal }>();
  const byDepartment = new Map<string, Decimal>();
  const byCostCenter = new Map<string, Decimal>();

  type Decimal = ReturnType<typeof toDecimal>;

  for (const { claim, employeeName, employeeNumber } of claimsRows) {
    if (["SUBMITTED", "MANAGER_REVIEW", "FINANCE_REVIEW"].includes(claim.status)) {
      pendingApprovalAmount = pendingApprovalAmount.plus(toDecimal(claim.claimedTotalAmount));
    }
    if (["APPROVED", "PARTIALLY_APPROVED"].includes(claim.status)) {
      approvedUnpostedCommitment = approvedUnpostedCommitment.plus(
        toDecimal(claim.approvedTotalAmount)
      );
    }
    const isPosted = ["POSTED", "REIMBURSEMENT_PENDING", "REIMBURSED", "CLOSED"].includes(
      claim.status
    );
    if (isPosted && !claim.reversalJournalEntryId) {
      postedExpenseTotal = postedExpenseTotal.plus(toDecimal(claim.approvedTotalAmount));
      outstandingReimbursementTotal = outstandingReimbursementTotal.plus(
        toDecimal(claim.reimbursableBalance)
      );
      recoverableInputTaxOnExpenses = recoverableInputTaxOnExpenses.plus(
        toDecimal(claim.recoverableTaxTotal)
      );
      const dept = claim.departmentCode || "UNASSIGNED";
      const cc = claim.costCenterCode || "UNASSIGNED";
      byDepartment.set(dept, (byDepartment.get(dept) ?? toDecimal(0)).plus(toDecimal(claim.approvedTotalAmount)));
      byCostCenter.set(cc, (byCostCenter.get(cc) ?? toDecimal(0)).plus(toDecimal(claim.approvedTotalAmount)));
    }

    const empRec = byEmployee.get(claim.employeeProfileId) ?? {
      employeeNumber,
      employeeName,
      claimed: toDecimal(0),
      posted: toDecimal(0),
      outstandingReimb: toDecimal(0),
    };
    empRec.claimed = empRec.claimed.plus(toDecimal(claim.claimedTotalAmount));
    if (isPosted && !claim.reversalJournalEntryId) {
      empRec.posted = empRec.posted.plus(toDecimal(claim.approvedTotalAmount));
      empRec.outstandingReimb = empRec.outstandingReimb.plus(toDecimal(claim.reimbursableBalance));
    }
    byEmployee.set(claim.employeeProfileId, empRec);
  }

  const byCategory = new Map<string, { code: string; name: string; amount: Decimal }>();
  for (const { line, claimStatus, categoryCode, categoryName } of claimLinesRows) {
    if (!["POSTED", "REIMBURSEMENT_PENDING", "REIMBURSED", "CLOSED"].includes(claimStatus)) continue;
    if (line.lineStatus === "REJECTED") continue;
    const rec = byCategory.get(line.categoryId) ?? {
      code: categoryCode,
      name: categoryName,
      amount: toDecimal(0),
    };
    rec.amount = rec.amount.plus(toDecimal(line.approvedAmount));
    byCategory.set(line.categoryId, rec);
  }

  let outstandingAdvancesTotal = toDecimal(0);
  let overdueAdvancesCount = 0;
  for (const { advance } of advancesRows) {
    if (["DISBURSED", "PARTIALLY_SETTLED"].includes(advance.status)) {
      const out = toDecimal(advance.outstandingBalance);
      outstandingAdvancesTotal = outstandingAdvancesTotal.plus(out);
      if (advance.expectedSettlementDate && advance.expectedSettlementDate < today && out.gt(0)) {
        overdueAdvancesCount += 1;
      }
    }
  }

  // GL Reconciliation for Employee Reimbursement Liability & Employee Advance Asset
  let glReimbursementLiability = toDecimal(0);
  let glEmployeeAdvanceAsset = toDecimal(0);
  const controlAccIds = [
    settings.defaultReimbursementLiabilityAccountId,
    settings.defaultEmployeeAdvanceAccountId,
  ].filter(Boolean) as string[];

  if (controlAccIds.length > 0) {
    const glSums = await db
      .select({
        accountId: journalLines.accountId,
        debits: sql<string>`COALESCE(SUM(${journalLines.debitAmount}), 0)`,
        credits: sql<string>`COALESCE(SUM(${journalLines.creditAmount}), 0)`,
      })
      .from(journalLines)
      .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
      .where(
        and(
          eq(journalEntries.companyId, params.companyId),
          inArray(journalEntries.status, ["POSTED", "REVERSED"]),
          inArray(journalLines.accountId, controlAccIds)
        )
      )
      .groupBy(journalLines.accountId);

    for (const g of glSums) {
      if (g.accountId === settings.defaultReimbursementLiabilityAccountId) {
        glReimbursementLiability = toDecimal(g.credits).minus(toDecimal(g.debits));
      }
      if (g.accountId === settings.defaultEmployeeAdvanceAccountId) {
        glEmployeeAdvanceAsset = toDecimal(g.debits).minus(toDecimal(g.credits));
      }
    }
  }

  let publishedBudgetTotal = toDecimal(0);
  if (publishedBudgets.length > 0) {
    const bLines = await db
      .select()
      .from(budgetLines)
      .where(
        and(
          eq(budgetLines.companyId, params.companyId),
          inArray(
            budgetLines.budgetId,
            publishedBudgets.map((b) => b.id)
          )
        )
      );
    for (const bl of bLines) {
      publishedBudgetTotal = publishedBudgetTotal.plus(toDecimal(bl.budgetAmount));
    }
  }

  const liabilityVariance = outstandingReimbursementTotal.minus(glReimbursementLiability);
  const advanceVariance = outstandingAdvancesTotal.minus(glEmployeeAdvanceAsset);

  return {
    asOfDate: today,
    kpis: {
      pendingApprovalAmount: toFixedMoney4(pendingApprovalAmount),
      approvedUnpostedCommitment: toFixedMoney4(approvedUnpostedCommitment),
      postedExpenseTotal: toFixedMoney4(postedExpenseTotal),
      outstandingReimbursementTotal: toFixedMoney4(outstandingReimbursementTotal),
      outstandingAdvancesTotal: toFixedMoney4(outstandingAdvancesTotal),
      overdueAdvancesCount,
      recoverableInputTaxOnExpenses: toFixedMoney4(recoverableInputTaxOnExpenses),
      publishedBudgetTotal: toFixedMoney4(publishedBudgetTotal),
    },
    reconciliation: {
      subledgerReimbursementLiability: toFixedMoney4(outstandingReimbursementTotal),
      glReimbursementLiability: toFixedMoney4(glReimbursementLiability),
      liabilityDifference: toFixedMoney4(liabilityVariance),
      isLiabilityReconciled: liabilityVariance.abs().lte(toDecimal("0.01")),
      subledgerAdvanceAsset: toFixedMoney4(outstandingAdvancesTotal),
      glAdvanceAsset: toFixedMoney4(glEmployeeAdvanceAsset),
      advanceDifference: toFixedMoney4(advanceVariance),
      isAdvanceReconciled: advanceVariance.abs().lte(toDecimal("0.01")),
    },
    employeeSummaries: Array.from(byEmployee.values()).map((e) => ({
      employeeNumber: e.employeeNumber,
      employeeName: e.employeeName,
      claimedTotal: toFixedMoney4(e.claimed),
      postedTotal: toFixedMoney4(e.posted),
      outstandingReimbursement: toFixedMoney4(e.outstandingReimb),
    })),
    expenseByCategory: Array.from(byCategory.values()).map((c) => ({
      code: c.code,
      name: c.name,
      amount: toFixedMoney4(c.amount),
    })),
    expenseByDepartment: Array.from(byDepartment.entries()).map(([department, amt]) => ({
      department,
      amount: toFixedMoney4(amt),
    })),
    expenseByCostCenter: Array.from(byCostCenter.entries()).map(([costCenter, amt]) => ({
      costCenter,
      amount: toFixedMoney4(amt),
    })),
    claims: claimsRows,
    advances: advancesRows,
    settlements: settlementsRows,
    reimbursements: reimbursementsRows,
  };
}

export async function renderExpenseClaimPdfBytes(params: {
  companyId: string;
  companyName: string;
  claimId: string;
}): Promise<{ filename: string; bytes: Uint8Array }> {
  const db = getDb();
  const [row] = await db
    .select({
      claim: expenseClaims,
      employee: employeeExpenseProfiles,
    })
    .from(expenseClaims)
    .innerJoin(
      employeeExpenseProfiles,
      eq(expenseClaims.employeeProfileId, employeeExpenseProfiles.id)
    )
    .where(
      and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
    );
  if (!row) throw new NotFoundError("Expense claim not found.");

  const lines = await db
    .select({
      line: expenseClaimLines,
      categoryName: expenseCategories.name,
    })
    .from(expenseClaimLines)
    .innerJoin(expenseCategories, eq(expenseClaimLines.categoryId, expenseCategories.id))
    .where(eq(expenseClaimLines.claimId, row.claim.id))
    .orderBy(asc(expenseClaimLines.lineNumber));

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 790;
  page.drawText(params.companyName, { x: 50, y, size: 15, font: bold, color: rgb(0.08, 0.11, 0.18) });
  page.drawText("EMPLOYEE EXPENSE CLAIM", { x: 350, y, size: 14, font: bold, color: rgb(0.31, 0.43, 0.96) });
  y -= 26;

  page.drawText(`Claim #: ${row.claim.claimNumber}`, { x: 50, y, size: 10, font: bold });
  page.drawText(`Status: ${row.claim.status}`, { x: 350, y, size: 10, font: bold });
  y -= 18;
  page.drawText(`Employee: ${row.employee.displayName} (${row.employee.employeeNumber})`, {
    x: 50,
    y,
    size: 10,
    font,
  });
  page.drawText(`Claim Date: ${row.claim.claimDate}`, { x: 350, y, size: 10, font });
  y -= 18;
  page.drawText(`Purpose: ${row.claim.businessPurpose.slice(0, 75)}`, { x: 50, y, size: 10, font });
  y -= 28;

  page.drawText("Date", { x: 50, y, size: 9, font: bold });
  page.drawText("Category", { x: 120, y, size: 9, font: bold });
  page.drawText("Description", { x: 225, y, size: 9, font: bold });
  page.drawText("Claimed", { x: 420, y, size: 9, font: bold });
  page.drawText("Approved", { x: 490, y, size: 9, font: bold });
  y -= 16;

  for (const { line, categoryName } of lines.slice(0, 22)) {
    page.drawText(line.expenseDate, { x: 50, y, size: 9, font });
    page.drawText(categoryName.slice(0, 16), { x: 120, y, size: 9, font });
    page.drawText(line.description.slice(0, 32), { x: 225, y, size: 9, font });
    page.drawText(Number(line.totalAmount).toFixed(2), { x: 420, y, size: 9, font });
    page.drawText(Number(line.approvedAmount).toFixed(2), { x: 490, y, size: 9, font: bold });
    y -= 16;
  }

  y -= 14;
  page.drawText(`Claimed Total: ${row.claim.currencyCode} ${Number(row.claim.claimedTotalAmount).toFixed(2)}`, {
    x: 350,
    y,
    size: 10,
    font,
  });
  y -= 16;
  page.drawText(`Approved Total: ${row.claim.currencyCode} ${Number(row.claim.approvedTotalAmount).toFixed(2)}`, {
    x: 350,
    y,
    size: 10,
    font: bold,
  });
  y -= 16;
  page.drawText(`Reimbursable Balance: ${row.claim.currencyCode} ${Number(row.claim.reimbursableBalance).toFixed(2)}`, {
    x: 350,
    y,
    size: 10,
    font: bold,
  });

  const bytes = await pdf.save();
  return { filename: `${row.claim.claimNumber}.pdf`, bytes };
}
