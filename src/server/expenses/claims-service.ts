import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  employeeExpenseProfiles,
  expenseCategories,
  expenseClaimApprovals,
  expenseClaimLines,
  expenseClaims,
  expensePolicies,
  expenseReceipts,
  purchaseSettings,
  taxCodes,
  taxJurisdictions,
  type ExpenseClaimStatus,
  type ExpenseLineType,
  type ExpensePaymentMethod,
  type TaxCodeCategory,
  type TaxTreatment,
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
import {
  evaluateBudgetControlForLines,
  recordBudgetOverride,
} from "@/server/budgets/control-service";
import { isTaxEffectiveOnDate } from "@/server/tax/engine";
import { syncPostedTaxRegister } from "@/server/tax/register-returns-service";
import { withTransaction } from "@/server/transactions/with-transaction";
import {
  assertValidExpenseClaimTransition,
  calculateExpenseClaimLine,
  computeClaimApprovalAllocation,
  detectDuplicateExpenseCandidate,
  determineNextApprovalTarget,
  evaluateExpensePolicyCompliance,
} from "./engine";
import {
  allocateNextExpenseDocumentNumber,
  getEmployeeProfileForUser,
  getOrInitExpenseSettings,
} from "./master-storage-service";

export interface ExpenseClaimLineDraftInput {
  expenseDate: string;
  categoryId: string;
  lineType?: ExpenseLineType;
  merchantName?: string | null;
  description: string;
  paymentMethod?: ExpensePaymentMethod;
  costCenterCode?: string | null;
  amountBeforeTax?: string | number;
  taxCodeId?: string | null;
  taxTreatment?: TaxTreatment;
  mileageStartLocation?: string | null;
  mileageEndLocation?: string | null;
  mileageDistance?: string | number | null;
  perDiemStartDate?: string | null;
  perDiemEndDate?: string | null;
  perDiemDays?: string | number | null;
}

export async function listExpenseClaims(params: {
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  onlyMine?: boolean;
  employeeProfileId?: string;
  status?: string;
  departmentCode?: string;
  costCenterCode?: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = getDb();
  const conds = [eq(expenseClaims.companyId, params.companyId)];

  if (!params.canViewAll || params.onlyMine) {
    const myProfile = await getEmployeeProfileForUser(params.companyId, params.actorUserId);
    if (!myProfile) return [];
    conds.push(eq(expenseClaims.employeeProfileId, myProfile.id));
  } else if (params.employeeProfileId) {
    conds.push(eq(expenseClaims.employeeProfileId, params.employeeProfileId));
  }

  if (params.status) conds.push(eq(expenseClaims.status, params.status));
  if (params.departmentCode) conds.push(eq(expenseClaims.departmentCode, params.departmentCode));
  if (params.costCenterCode) conds.push(eq(expenseClaims.costCenterCode, params.costCenterCode));
  if (params.startDate) conds.push(gte(expenseClaims.claimDate, params.startDate));
  if (params.endDate) conds.push(lte(expenseClaims.claimDate, params.endDate));

  return db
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
    .where(and(...conds))
    .orderBy(desc(expenseClaims.claimDate), desc(expenseClaims.createdAt));
}

export async function getExpenseClaimDetail(params: {
  companyId: string;
  claimId: string;
  actorUserId: string;
  canViewAll: boolean;
}) {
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

  if (
    !params.canViewAll &&
    row.employee.userId !== params.actorUserId &&
    row.claim.createdByUserId !== params.actorUserId
  ) {
    throw new AuthorizationError("You do not have permission to view another employee's expense claim.");
  }

  const [lines, approvals, receipts] = await Promise.all([
    db
      .select({
        line: expenseClaimLines,
        categoryName: expenseCategories.name,
        categoryCode: expenseCategories.code,
      })
      .from(expenseClaimLines)
      .innerJoin(expenseCategories, eq(expenseClaimLines.categoryId, expenseCategories.id))
      .where(eq(expenseClaimLines.claimId, row.claim.id))
      .orderBy(asc(expenseClaimLines.lineNumber)),
    db
      .select()
      .from(expenseClaimApprovals)
      .where(eq(expenseClaimApprovals.claimId, row.claim.id))
      .orderBy(desc(expenseClaimApprovals.createdAt)),
    db
      .select()
      .from(expenseReceipts)
      .where(eq(expenseReceipts.claimId, row.claim.id))
      .orderBy(desc(expenseReceipts.createdAt)),
  ]);

  return {
    claim: row.claim,
    employee: {
      id: row.employee.id,
      employeeNumber: row.employee.employeeNumber,
      displayName: row.employee.displayName,
      departmentCode: row.employee.departmentCode,
      costCenterCode: row.employee.costCenterCode,
    },
    lines,
    approvals,
    receipts,
  };
}

export async function createExpenseClaimDraft(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canManageForOthers: boolean;
  employeeProfileId?: string | null;
  policyId?: string | null;
  claimDate: string;
  expensePeriodStart?: string | null;
  expensePeriodEnd?: string | null;
  businessPurpose: string;
  description?: string | null;
  policyExceptionReason?: string | null;
  lines: ExpenseClaimLineDraftInput[];
}) {
  if (!params.lines.length) {
    throw new ValidationError("An expense claim requires at least one expense line.");
  }

  const db = getDb();
  let emp = params.employeeProfileId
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

  if (!emp) {
    throw new ValidationError("Active employee expense profile not found for this claimant.");
  }
  if (emp.status !== "ACTIVE") {
    throw new ValidationError(`Employee profile ${emp.employeeNumber} is inactive.`);
  }
  if (!params.canManageForOthers && emp.userId !== params.actorUserId) {
    throw new AuthorizationError("You can only create expense claims for your own employee profile.");
  }

  const policy = params.policyId
    ? (
        await db
          .select()
          .from(expensePolicies)
          .where(
            and(
              eq(expensePolicies.id, params.policyId),
              eq(expensePolicies.companyId, params.companyId)
            )
          )
      )[0]
    : (
        await db
          .select()
          .from(expensePolicies)
          .where(
            and(eq(expensePolicies.companyId, params.companyId), eq(expensePolicies.isActive, true))
          )
      )[0];

  const categoryIds = Array.from(new Set(params.lines.map((l) => l.categoryId)));
  const cats = await db
    .select()
    .from(expenseCategories)
    .where(
      and(
        eq(expenseCategories.companyId, params.companyId),
        inArray(expenseCategories.id, categoryIds)
      )
    );
  const catMap = new Map(cats.map((c) => [c.id, c]));
  if (catMap.size !== categoryIds.length) {
    throw new ValidationError("One or more expense categories do not belong to this company.");
  }

  const companyTaxCodes = await db
    .select()
    .from(taxCodes)
    .where(eq(taxCodes.companyId, params.companyId));
  const taxMap = new Map(companyTaxCodes.map((t) => [t.id, t]));

  let claimedTotal = toDecimal(0);
  let recovTaxTotal = toDecimal(0);
  let nonRecovTaxTotal = toDecimal(0);

  const computedLines = params.lines.map((raw, idx) => {
    const cat = catMap.get(raw.categoryId)!;
    if (cat.status !== "ACTIVE") {
      throw new ValidationError(`Category ${cat.name} is archived.`);
    }

    const effectiveTaxCodeId = raw.taxCodeId ?? cat.defaultTaxCodeId ?? null;
    const tc = effectiveTaxCodeId ? taxMap.get(effectiveTaxCodeId) : null;
    if (effectiveTaxCodeId && !tc) {
      throw new ValidationError(`Tax code on line ${idx + 1} does not belong to this company.`);
    }
    if (
      tc &&
      !isTaxEffectiveOnDate({
        effectiveFrom: tc.effectiveFrom,
        effectiveTo: tc.effectiveTo,
        transactionDate: raw.expenseDate,
      })
    ) {
      throw new ValidationError(
        `Tax code ${tc.code} is not effective on expense date ${raw.expenseDate}.`
      );
    }

    const calc = calculateExpenseClaimLine({
      lineType: raw.lineType ?? "STANDARD",
      amountBeforeTax: raw.amountBeforeTax,
      mileageDistance: raw.mileageDistance,
      mileageRatePerUnit: policy?.mileageRatePerUnit ?? null,
      perDiemDays: raw.perDiemDays,
      perDiemDailyRate: policy?.perDiemDailyRate ?? null,
      taxTreatment: raw.taxTreatment ?? (cat.taxTreatment as TaxTreatment),
      taxCategory: (tc?.category as TaxCodeCategory | undefined) ?? "STANDARD",
      taxRatePercent: tc?.ratePercent ?? 0,
      recoverablePercent: tc?.recoverablePercent ?? 100,
    });

    claimedTotal = claimedTotal.plus(toDecimal(calc.totalAmount));
    recovTaxTotal = recovTaxTotal.plus(toDecimal(calc.recoverableTaxAmount));
    nonRecovTaxTotal = nonRecovTaxTotal.plus(toDecimal(calc.nonRecoverableTaxAmount));

    return {
      raw,
      cat,
      tc,
      calc,
      lineNumber: idx + 1,
    };
  });

  // Duplicate claim warning check across previous non-cancelled claims of same employee
  const priorLines = await db
    .select({
      expenseDate: expenseClaimLines.expenseDate,
      totalAmount: expenseClaimLines.totalAmount,
      merchantName: expenseClaimLines.merchantName,
    })
    .from(expenseClaimLines)
    .innerJoin(expenseClaims, eq(expenseClaimLines.claimId, expenseClaims.id))
    .where(
      and(
        eq(expenseClaims.companyId, params.companyId),
        eq(expenseClaims.employeeProfileId, emp.id),
        ne(expenseClaims.status, "CANCELLED")
      )
    );

  const hasDuplicateWarning = detectDuplicateExpenseCandidate(
    priorLines,
    computedLines.map((c) => ({
      expenseDate: c.raw.expenseDate,
      totalAmount: c.calc.totalAmount,
      merchantName: c.raw.merchantName,
    }))
  );

  const policyCheck = evaluateExpensePolicyCompliance({
    claimDate: params.claimDate,
    lines: computedLines.map((c) => ({
      lineNumber: c.lineNumber,
      categoryId: c.cat.id,
      categoryName: c.cat.name,
      categoryMaxAmount: c.cat.maxClaimAmount,
      categoryRequiresReceipt: c.cat.requiresReceipt,
      expenseDate: c.raw.expenseDate,
      totalAmount: c.calc.totalAmount,
      hasReceipt: true, // Receipts attached after draft creation; enforced on submission
    })),
    policy,
    checkReceipts: false,
  });

  return withTransaction(async (tx) => {
    const claimNumber = await allocateNextExpenseDocumentNumber(tx, params.companyId, "CLAIM");
    const [created] = await tx
      .insert(expenseClaims)
      .values({
        companyId: params.companyId,
        claimNumber,
        employeeProfileId: emp.id,
        policyId: policy?.id ?? null,
        departmentCode: emp.departmentCode,
        costCenterCode: emp.costCenterCode,
        claimDate: params.claimDate,
        expensePeriodStart: params.expensePeriodStart ?? null,
        expensePeriodEnd: params.expensePeriodEnd ?? null,
        businessPurpose: params.businessPurpose.trim(),
        description: params.description?.trim() ?? null,
        currencyCode: emp.defaultCurrency,
        claimedTotalAmount: toFixedMoney4(claimedTotal),
        recoverableTaxTotal: toFixedMoney4(recovTaxTotal),
        nonRecoverableTaxTotal: toFixedMoney4(nonRecovTaxTotal),
        status: "DRAFT",
        hasDuplicateWarning,
        policyWarnings: policyCheck.warnings,
        policyExceptionReason: params.policyExceptionReason?.trim() ?? null,
        createdByUserId: params.actorUserId,
      })
      .returning();

    await tx.insert(expenseClaimLines).values(
      computedLines.map((c) => ({
        companyId: params.companyId,
        claimId: created.id,
        lineNumber: c.lineNumber,
        expenseDate: c.raw.expenseDate,
        categoryId: c.cat.id,
        expenseAccountId: c.cat.defaultExpenseAccountId,
        lineType: c.calc.lineType,
        merchantName: c.raw.merchantName?.trim() ?? null,
        description: c.raw.description.trim(),
        paymentMethod: c.raw.paymentMethod ?? "PERSONAL_CARD",
        costCenterCode: c.raw.costCenterCode ?? emp.costCenterCode ?? null,
        amountBeforeTax: c.calc.amountBeforeTax,
        taxCodeId: c.tc?.id ?? null,
        taxTreatment: c.raw.taxTreatment ?? c.cat.taxTreatment,
        taxRatePercent: c.tc?.ratePercent ?? "0.0000",
        taxableAmount: c.calc.taxableAmount,
        taxAmount: c.calc.taxAmount,
        recoverableTaxAmount: c.calc.recoverableTaxAmount,
        nonRecoverableTaxAmount: c.calc.nonRecoverableTaxAmount,
        totalAmount: c.calc.totalAmount,
        approvedAmount: c.calc.totalAmount,
        rejectedAmount: "0.0000",
        lineStatus: "PENDING",
        mileageStartLocation: c.raw.mileageStartLocation ?? null,
        mileageEndLocation: c.raw.mileageEndLocation ?? null,
        mileageDistance: c.calc.mileageDistanceSnapshot,
        mileageRateSnapshot: c.calc.mileageRateSnapshot,
        perDiemStartDate: c.raw.perDiemStartDate ?? null,
        perDiemEndDate: c.raw.perDiemEndDate ?? null,
        perDiemDays: c.calc.perDiemDaysSnapshot,
        perDiemRateSnapshot: c.calc.perDiemRateSnapshot,
      }))
    );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.claim_draft_created",
        targetType: "expense_claim",
        targetId: created.id,
        metadata: {
          claimNumber: created.claimNumber,
          claimedTotalAmount: created.claimedTotalAmount,
          hasDuplicateWarning,
        },
      },
      tx
    );

    return created;
  });
}

export async function submitExpenseClaim(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  claimId: string;
  policyExceptionReason?: string | null;
}) {
  const db = getDb();
  const detail = await getExpenseClaimDetail({
    companyId: params.companyId,
    claimId: params.claimId,
    actorUserId: params.actorUserId,
    canViewAll: params.canViewAll,
  });

  if (detail.claim.status !== "DRAFT" && detail.claim.status !== "REJECTED") {
    throw new ValidationError(`Only DRAFT or REJECTED claims can be submitted (current: ${detail.claim.status}).`);
  }

  const [settings, policy, cats] = await Promise.all([
    getOrInitExpenseSettings(params.companyId),
    detail.claim.policyId
      ? db
          .select()
          .from(expensePolicies)
          .where(eq(expensePolicies.id, detail.claim.policyId))
          .then((r) => r[0])
      : Promise.resolve(null),
    db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.companyId, params.companyId)),
  ]);
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const claimHasAnyReceipt = detail.receipts.length > 0;
  const lineReceiptSet = new Set(detail.receipts.map((r) => r.claimLineId).filter(Boolean));

  const policyEval = evaluateExpensePolicyCompliance({
    claimDate: detail.claim.claimDate,
    lines: detail.lines.map(({ line }) => {
      const cat = catMap.get(line.categoryId);
      return {
        lineNumber: line.lineNumber,
        categoryId: line.categoryId,
        categoryName: cat?.name ?? "Category",
        categoryMaxAmount: cat?.maxClaimAmount,
        categoryRequiresReceipt: cat?.requiresReceipt,
        expenseDate: line.expenseDate,
        totalAmount: line.totalAmount,
        hasReceipt: lineReceiptSet.has(line.id) || claimHasAnyReceipt,
      };
    }),
    policy,
    checkReceipts: true,
  });

  const effectiveException =
    params.policyExceptionReason?.trim() || detail.claim.policyExceptionReason || null;

  if (!policyEval.compliant) {
    if (policy && !policy.allowPolicyExceptions) {
      throw new ValidationError(`Expense policy violation: ${policyEval.warnings.join(" ")}`);
    }
    if (!effectiveException) {
      throw new ValidationError(
        `Policy exception reason is required before submitting: ${policyEval.warnings.join(" ")}`
      );
    }
  }

  const anyCatApproval = detail.lines.some(
    ({ line }) => catMap.get(line.categoryId)?.requiresApproval !== false
  );
  const nextTarget = determineNextApprovalTarget({
    claimedTotalAmount: detail.claim.claimedTotalAmount,
    requireManagerReview: settings.requireManagerReview,
    requireFinanceReview: settings.requireFinanceReview,
    financeReviewThreshold: policy?.financeApprovalThreshold ?? settings.financeReviewThreshold,
    anyCategoryRequiresApproval: anyCatApproval,
  });

  assertValidExpenseClaimTransition(detail.claim.status as ExpenseClaimStatus, nextTarget);

  return withTransaction(async (tx) => {
    const [updated] = await tx
      .update(expenseClaims)
      .set({
        status: nextTarget,
        policyWarnings: policyEval.warnings,
        policyExceptionReason: effectiveException,
        rejectionReason: null,
        submittedAt: new Date(),
        ...(nextTarget === "APPROVED"
          ? { approvedTotalAmount: detail.claim.claimedTotalAmount }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(expenseClaims.id, detail.claim.id))
      .returning();

    await tx.insert(expenseClaimApprovals).values({
      companyId: params.companyId,
      claimId: detail.claim.id,
      stage: "SUBMISSION",
      decision: "SUBMITTED",
      actorUserId: params.actorUserId,
      comments: effectiveException,
    });

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.claim_submitted",
        targetType: "expense_claim",
        targetId: updated.id,
        metadata: { claimNumber: updated.claimNumber, nextStage: nextTarget },
      },
      tx
    );

    return updated;
  });
}

export async function withdrawOrCancelExpenseClaim(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canViewAll: boolean;
  claimId: string;
  action: "withdraw" | "cancel";
  reason?: string | null;
}) {
  const detail = await getExpenseClaimDetail({
    companyId: params.companyId,
    claimId: params.claimId,
    actorUserId: params.actorUserId,
    canViewAll: params.canViewAll,
  });

  const target: ExpenseClaimStatus = params.action === "withdraw" ? "DRAFT" : "CANCELLED";
  if (detail.claim.journalEntryId && !detail.claim.reversalJournalEntryId) {
    throw new ConflictError("Posted expense claims must be reversed rather than cancelled directly.");
  }
  assertValidExpenseClaimTransition(detail.claim.status as ExpenseClaimStatus, target);

  return withTransaction(async (tx) => {
    const [updated] = await tx
      .update(expenseClaims)
      .set({ status: target, updatedAt: new Date() })
      .where(eq(expenseClaims.id, detail.claim.id))
      .returning();

    await tx.insert(expenseClaimApprovals).values({
      companyId: params.companyId,
      claimId: detail.claim.id,
      stage: params.action === "withdraw" ? "WITHDRAWAL" : "CANCELLATION",
      decision: params.action === "withdraw" ? "WITHDRAWN" : "CANCELLED",
      actorUserId: params.actorUserId,
      comments: params.reason?.trim() ?? null,
    });

    return updated;
  });
}

export async function reviewExpenseClaim(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  claimId: string;
  decision: "APPROVE" | "REJECT";
  comments?: string | null;
  lineApprovals?: Array<{ lineId: string; approvedAmount: string | number }>;
}) {
  const db = getDb();
  const [claim] = await db
    .select()
    .from(expenseClaims)
    .where(
      and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
    );
  if (!claim) throw new NotFoundError("Expense claim not found.");

  const [emp, settings, lines] = await Promise.all([
    db
      .select()
      .from(employeeExpenseProfiles)
      .where(eq(employeeExpenseProfiles.id, claim.employeeProfileId))
      .then((r) => r[0]),
    getOrInitExpenseSettings(params.companyId),
    db
      .select()
      .from(expenseClaimLines)
      .where(eq(expenseClaimLines.claimId, claim.id))
      .orderBy(asc(expenseClaimLines.lineNumber)),
  ]);

  if (
    !settings.allowSelfApproval &&
    (claim.createdByUserId === params.actorUserId || emp?.userId === params.actorUserId)
  ) {
    throw new ConflictError("Separation of duties: claimants cannot approve or reject their own expense claims.");
  }

  if (params.decision === "REJECT") {
    if (!params.comments || params.comments.trim().length < 3) {
      throw new ValidationError("A rejection reason (at least 3 characters) is mandatory when rejecting a claim.");
    }
    assertValidExpenseClaimTransition(claim.status as ExpenseClaimStatus, "REJECTED");

    return withTransaction(async (tx) => {
      const [updated] = await tx
        .update(expenseClaims)
        .set({
          status: "REJECTED",
          rejectionReason: params.comments!.trim(),
          approvedTotalAmount: "0.0000",
          rejectedTotalAmount: claim.claimedTotalAmount,
          updatedAt: new Date(),
        })
        .where(eq(expenseClaims.id, claim.id))
        .returning();

      await tx.insert(expenseClaimApprovals).values({
        companyId: params.companyId,
        claimId: claim.id,
        stage: claim.status,
        decision: "REJECTED",
        actorUserId: params.actorUserId,
        comments: params.comments!.trim(),
      });

      await recordAuditEvent(
        {
          organizationId: params.organizationId,
          companyId: params.companyId,
          actorUserId: params.actorUserId,
          eventType: "expenses.claim_rejected",
          targetType: "expense_claim",
          targetId: updated.id,
          metadata: { claimNumber: updated.claimNumber, reason: updated.rejectionReason },
        },
        tx
      );
      return updated;
    });
  }

  // APPROVE or PARTIAL APPROVE
  const overrideMap = new Map(
    (params.lineApprovals ?? []).map((la) => [la.lineId, la.approvedAmount])
  );
  const allocation = computeClaimApprovalAllocation(
    lines.map((l) => ({
      id: l.id,
      totalAmount: l.totalAmount,
      recoverableTaxAmount: l.recoverableTaxAmount,
      nonRecoverableTaxAmount: l.nonRecoverableTaxAmount,
      approvedAmount: overrideMap.has(l.id) ? overrideMap.get(l.id)! : l.totalAmount,
    }))
  );

  let targetStatus: ExpenseClaimStatus = allocation.claimStatus;
  if (
    claim.status === "MANAGER_REVIEW" &&
    settings.requireFinanceReview &&
    toDecimal(allocation.approvedTotalAmount).gte(toDecimal(settings.financeReviewThreshold))
  ) {
    targetStatus = "FINANCE_REVIEW";
  }

  assertValidExpenseClaimTransition(claim.status as ExpenseClaimStatus, targetStatus);

  // Evaluate Phase 12 budget control advisory findings at approval time
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const budgetCheck = await evaluateBudgetControlForLines({
    companyId: params.companyId,
    transactionDate: claim.claimDate,
    lines: allocation.lineResults
      .filter((lr) => toDecimal(lr.proRataNetExpenseDebit).gt(0))
      .map((lr) => ({
        accountId: lineById.get(lr.id)!.expenseAccountId,
        amount: lr.proRataNetExpenseDebit,
      })),
  });

  return withTransaction(async (tx) => {
    for (const lr of allocation.lineResults) {
      await tx
        .update(expenseClaimLines)
        .set({
          approvedAmount: lr.approvedAmount,
          rejectedAmount: lr.rejectedAmount,
          recoverableTaxAmount: lr.proRataRecoverableTax,
          nonRecoverableTaxAmount: lr.proRataNonRecoverableTax,
          lineStatus: lr.lineStatus,
        })
        .where(eq(expenseClaimLines.id, lr.id));
    }

    const [updated] = await tx
      .update(expenseClaims)
      .set({
        status: targetStatus,
        approvedTotalAmount: allocation.approvedTotalAmount,
        rejectedTotalAmount: allocation.rejectedTotalAmount,
        recoverableTaxTotal: allocation.recoverableTaxTotal,
        nonRecoverableTaxTotal: allocation.nonRecoverableTaxTotal,
        ...(claim.status === "MANAGER_REVIEW"
          ? { managerApprovedByUserId: params.actorUserId }
          : { financeApprovedByUserId: params.actorUserId }),
        updatedAt: new Date(),
      })
      .where(eq(expenseClaims.id, claim.id))
      .returning();

    await tx.insert(expenseClaimApprovals).values({
      companyId: params.companyId,
      claimId: claim.id,
      stage: claim.status,
      decision: targetStatus === "FINANCE_REVIEW" ? "APPROVED" : allocation.claimStatus,
      actorUserId: params.actorUserId,
      comments: params.comments?.trim() ?? null,
    });

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "expenses.claim_approved",
        targetType: "expense_claim",
        targetId: updated.id,
        metadata: {
          claimNumber: updated.claimNumber,
          status: targetStatus,
          approvedTotalAmount: updated.approvedTotalAmount,
          budgetFindingsCount: budgetCheck.findings.length,
        },
      },
      tx
    );

    return { claim: updated, budgetCheck };
  });
}

export async function postApprovedExpenseClaim(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  canOverrideBudget: boolean;
  claimId: string;
  postingDate?: string;
  budgetOverrideReason?: string | null;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [claim] = await db
    .select()
    .from(expenseClaims)
    .where(
      and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
    );
  if (!claim) throw new NotFoundError("Expense claim not found.");

  if (claim.journalEntryId && ["POSTED", "REIMBURSEMENT_PENDING", "REIMBURSED", "CLOSED"].includes(claim.status)) {
    return claim;
  }
  if (claim.status !== "APPROVED" && claim.status !== "PARTIALLY_APPROVED") {
    throw new ConflictError(
      `Only APPROVED or PARTIALLY_APPROVED expense claims can be posted to the General Ledger (current: ${claim.status}).`
    );
  }

  const [settings, lines, [pSettings], companyTaxCodes, companyJurs] = await Promise.all([
    getOrInitExpenseSettings(params.companyId),
    db
      .select()
      .from(expenseClaimLines)
      .where(eq(expenseClaimLines.claimId, claim.id))
      .orderBy(asc(expenseClaimLines.lineNumber)),
    db.select().from(purchaseSettings).where(eq(purchaseSettings.companyId, params.companyId)),
    db.select().from(taxCodes).where(eq(taxCodes.companyId, params.companyId)),
    db.select().from(taxJurisdictions).where(eq(taxJurisdictions.companyId, params.companyId)),
  ]);

  if (!settings.defaultReimbursementLiabilityAccountId) {
    throw new ValidationError(
      "Default Employee Reimbursement Liability account must be configured in Expense Settings before posting."
    );
  }

  const activeLines = lines.filter((l) => toDecimal(l.approvedAmount).gt(0));
  if (!activeLines.length) {
    throw new ValidationError("Claim has no approved positive expense lines to post.");
  }

  const txDate = params.postingDate ?? claim.claimDate;
  const taxCodeMap = new Map(companyTaxCodes.map((t) => [t.id, t]));
  const fallbackInputTaxAccId =
    pSettings?.defaultInputTaxAccountId ??
    companyJurs.find((j) => j.inputTaxAccountId)?.inputTaxAccountId ??
    null;

  // Phase 12 Budget Control Enforcement at authoritative posting
  const budgetLinesToCheck = activeLines.map((l) => ({
    accountId: l.expenseAccountId,
    amount: toFixedMoney4(toDecimal(l.approvedAmount).minus(toDecimal(l.recoverableTaxAmount))),
  }));
  const budgetEval = await evaluateBudgetControlForLines({
    companyId: params.companyId,
    transactionDate: txDate,
    lines: budgetLinesToCheck,
  });

  if (budgetEval.hasBlockingBreach) {
    if (!params.canOverrideBudget || !params.budgetOverrideReason?.trim()) {
      throw new ConflictError(
        "Expense claim breaches a BLOCKING published budget threshold. Provide an authorized budget override reason."
      );
    }
    await recordBudgetOverride({
      organizationId: params.organizationId,
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      sourceType: "EXPENSE_CLAIM",
      sourceId: claim.id,
      reason: params.budgetOverrideReason.trim(),
      findings: budgetEval.findings,
    });
  }

  // Build balanced double-entry journal lines
  const journalLinesInput: Array<{
    accountId: string;
    description: string;
    debitAmount: string;
    creditAmount: string;
  }> = [];

  let totalDebits = toDecimal(0);
  for (const l of activeLines) {
    const approved = toDecimal(l.approvedAmount);
    const recovTax = toDecimal(l.recoverableTaxAmount);
    const netExpDebit = approved.minus(recovTax);

    if (netExpDebit.gt(0)) {
      journalLinesInput.push({
        accountId: l.expenseAccountId,
        description: `${claim.claimNumber} L${l.lineNumber}: ${l.description}`,
        debitAmount: toFixedMoney4(netExpDebit),
        creditAmount: "0.0000",
      });
      totalDebits = totalDebits.plus(netExpDebit);
    }

    if (recovTax.gt(0)) {
      const tc = l.taxCodeId ? taxCodeMap.get(l.taxCodeId) : null;
      const inputTaxAccId = tc?.inputTaxAccountId ?? fallbackInputTaxAccId;
      if (!inputTaxAccId) {
        throw new ValidationError(
          `Recoverable input tax account is not configured for line ${l.lineNumber}. Configure Input Tax Account in Tax Codes or Purchase Settings.`
        );
      }
      journalLinesInput.push({
        accountId: inputTaxAccId,
        description: `${claim.claimNumber} L${l.lineNumber} Recoverable Input Tax`,
        debitAmount: toFixedMoney4(recovTax),
        creditAmount: "0.0000",
      });
      totalDebits = totalDebits.plus(recovTax);
    }
  }

  journalLinesInput.push({
    accountId: settings.defaultReimbursementLiabilityAccountId,
    description: `Employee Reimbursement Liability — ${claim.claimNumber}`,
    debitAmount: "0.0000",
    creditAmount: toFixedMoney4(totalDebits),
  });

  const postedEntry = await AccountingPostingService.postJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    idempotencyKey: `exp-claim-post-${params.idempotencyKey}`,
    directInput: {
      transactionDate: txDate,
      referenceNumber: claim.claimNumber,
      description: `Expense Claim ${claim.claimNumber}: ${claim.businessPurpose}`,
      sourceType: "SYSTEM",
      sourceId: claim.id,
      currencyCode: claim.currencyCode,
      lines: journalLinesInput,
    },
  });

  const [updated] = await db
    .update(expenseClaims)
    .set({
      status: "REIMBURSEMENT_PENDING",
      reimbursableBalance: toFixedMoney4(totalDebits),
      budgetOverrideReason: params.budgetOverrideReason?.trim() ?? claim.budgetOverrideReason,
      journalEntryId: postedEntry.id,
      postedByUserId: params.actorUserId,
      postedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(expenseClaims.id, claim.id))
    .returning();

  await db.insert(expenseClaimApprovals).values({
    companyId: params.companyId,
    claimId: claim.id,
    stage: "POSTING",
    decision: "POSTED",
    actorUserId: params.actorUserId,
    comments: `Posted to GL Journal #${postedEntry.journalNumber}`,
  });

  // Synchronize Phase 17 Centralized Tax Register
  await syncPostedTaxRegister(params.companyId);

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.claim_posted",
    targetType: "expense_claim",
    targetId: updated.id,
    metadata: {
      claimNumber: updated.claimNumber,
      journalEntryId: postedEntry.id,
      reimbursableBalance: updated.reimbursableBalance,
    },
  });

  return updated;
}

export async function reversePostedExpenseClaim(params: {
  organizationId: string;
  companyId: string;
  actorUserId: string;
  claimId: string;
  reversalDate: string;
  reason: string;
  idempotencyKey: string;
}) {
  const db = getDb();
  const [claim] = await db
    .select()
    .from(expenseClaims)
    .where(
      and(eq(expenseClaims.id, params.claimId), eq(expenseClaims.companyId, params.companyId))
    );
  if (!claim) throw new NotFoundError("Expense claim not found.");
  if (!claim.journalEntryId) {
    throw new ValidationError("Expense claim has not been posted to the General Ledger.");
  }
  if (claim.reversalJournalEntryId) return claim;
  if (
    toDecimal(claim.reimbursedAmount).gt(0) ||
    toDecimal(claim.settledViaAdvanceAmount).gt(0)
  ) {
    throw new ConflictError(
      "Cannot reverse a posted expense claim that already has reimbursements or advance settlements. Reverse the reimbursement first."
    );
  }

  const reversal = await AccountingPostingService.reverseJournal({
    organizationId: params.organizationId,
    companyId: params.companyId,
    journalEntryId: claim.journalEntryId,
    reversalDate: params.reversalDate,
    reversalReason: params.reason,
    idempotencyKey: `exp-claim-rev-${params.idempotencyKey}`,
  });

  const [updated] = await db
    .update(expenseClaims)
    .set({
      status: "CANCELLED",
      reimbursableBalance: "0.0000",
      reversalJournalEntryId: reversal.id,
      updatedAt: new Date(),
    })
    .where(eq(expenseClaims.id, claim.id))
    .returning();

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: params.companyId,
    actorUserId: params.actorUserId,
    eventType: "expenses.claim_reversed",
    targetType: "expense_claim",
    targetId: updated.id,
    metadata: { reversalJournalEntryId: reversal.id, reason: params.reason },
  });

  return updated;
}
