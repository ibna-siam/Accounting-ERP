import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type {
  EmployeeAdvanceStatus,
  ExpenseClaimStatus,
  ExpenseLineType,
  TaxCodeCategory,
  TaxTreatment,
} from "@/lib/db/schema";
import { calculateCentralizedTaxLine, type DecimalInput } from "@/server/tax/engine";

export type { DecimalInput };

export function maskSensitiveAccount(val: string | null | undefined): string | null {
  if (!val) return null;
  const clean = val.trim();
  if (!clean) return null;
  if (clean.length <= 4) return "****";
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

export function computeMileageAmount(params: {
  distance: DecimalInput;
  ratePerUnit: DecimalInput;
}): {
  distance: string;
  ratePerUnit: string;
  amount: string;
} {
  const dist = toDecimal(params.distance);
  const rate = toDecimal(params.ratePerUnit);
  if (dist.lte(0)) {
    throw new ValidationError("Mileage distance must be greater than zero.");
  }
  if (rate.lte(0)) {
    throw new ValidationError("Configured mileage rate per unit must be greater than zero.");
  }
  const amount = dist.times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    distance: toFixedMoney4(dist),
    ratePerUnit: toFixedMoney4(rate),
    amount: toFixedMoney4(amount),
  };
}

export function computePerDiemAmount(params: {
  eligibleDays: DecimalInput;
  dailyRate: DecimalInput;
}): {
  eligibleDays: string;
  dailyRate: string;
  amount: string;
} {
  const days = toDecimal(params.eligibleDays);
  const rate = toDecimal(params.dailyRate);
  if (days.lte(0)) {
    throw new ValidationError("Per-diem eligible days must be greater than zero.");
  }
  if (rate.lte(0)) {
    throw new ValidationError("Configured per-diem daily rate must be greater than zero.");
  }
  const amount = days.times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  return {
    eligibleDays: days.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    dailyRate: toFixedMoney4(rate),
    amount: toFixedMoney4(amount),
  };
}

export interface ExpenseLineCalcInput {
  lineType?: ExpenseLineType;
  amountBeforeTax?: DecimalInput;
  mileageDistance?: DecimalInput | null;
  mileageRatePerUnit?: DecimalInput | null;
  perDiemDays?: DecimalInput | null;
  perDiemDailyRate?: DecimalInput | null;
  taxTreatment?: TaxTreatment;
  taxCategory?: TaxCodeCategory;
  taxRatePercent?: DecimalInput;
  recoverablePercent?: DecimalInput;
}

export interface ExpenseLineCalcResult {
  lineType: ExpenseLineType;
  amountBeforeTax: string;
  taxableAmount: string;
  taxAmount: string;
  recoverableTaxAmount: string;
  nonRecoverableTaxAmount: string;
  netExpenseAccountDebit: string; // taxableAmount + nonRecoverableTaxAmount
  totalAmount: string;
  mileageDistanceSnapshot: string | null;
  mileageRateSnapshot: string | null;
  perDiemDaysSnapshot: string | null;
  perDiemRateSnapshot: string | null;
}

/**
 * Computes deterministic expense line amounts and delegates tax extraction/splits
 * directly to Phase 17 calculateCentralizedTaxLine (zero duplicate tax math).
 */
export function calculateExpenseClaimLine(input: ExpenseLineCalcInput): ExpenseLineCalcResult {
  const lineType: ExpenseLineType = input.lineType ?? "STANDARD";
  let baseAmountStr: string;
  let mileageDistanceSnapshot: string | null = null;
  let mileageRateSnapshot: string | null = null;
  let perDiemDaysSnapshot: string | null = null;
  let perDiemRateSnapshot: string | null = null;

  if (lineType === "MILEAGE") {
    if (input.mileageDistance == null || input.mileageRatePerUnit == null) {
      throw new ValidationError("Mileage lines require distance and configured mileage rate.");
    }
    const m = computeMileageAmount({
      distance: input.mileageDistance,
      ratePerUnit: input.mileageRatePerUnit,
    });
    baseAmountStr = m.amount;
    mileageDistanceSnapshot = m.distance;
    mileageRateSnapshot = m.ratePerUnit;
  } else if (lineType === "PER_DIEM") {
    if (input.perDiemDays == null || input.perDiemDailyRate == null) {
      throw new ValidationError("Per-diem lines require eligible days and configured daily rate.");
    }
    const p = computePerDiemAmount({
      eligibleDays: input.perDiemDays,
      dailyRate: input.perDiemDailyRate,
    });
    baseAmountStr = p.amount;
    perDiemDaysSnapshot = p.eligibleDays;
    perDiemRateSnapshot = p.dailyRate;
  } else {
    const raw = toDecimal(input.amountBeforeTax ?? 0);
    if (raw.lte(0)) {
      throw new ValidationError("Expense line amount must be greater than zero.");
    }
    baseAmountStr = toFixedMoney4(raw);
  }

  const treatment: TaxTreatment =
    lineType === "MILEAGE" || lineType === "PER_DIEM"
      ? (input.taxTreatment ?? "EXEMPT")
      : (input.taxTreatment ?? "EXCLUSIVE");

  const taxCalc = calculateCentralizedTaxLine({
    amountAfterDiscount: baseAmountStr,
    ratePercent: input.taxRatePercent ?? 0,
    treatment,
    category: input.taxCategory ?? "STANDARD",
    direction: "INPUT",
    recoverablePercent: input.recoverablePercent ?? 100,
  });

  const netExpenseAccountDebit = toDecimal(taxCalc.taxableAmount).plus(
    toDecimal(taxCalc.nonRecoverableTaxAmount)
  );

  return {
    lineType,
    amountBeforeTax: baseAmountStr,
    taxableAmount: taxCalc.taxableAmount,
    taxAmount: taxCalc.taxAmount,
    recoverableTaxAmount: taxCalc.recoverableTaxAmount,
    nonRecoverableTaxAmount: taxCalc.nonRecoverableTaxAmount,
    netExpenseAccountDebit: toFixedMoney4(netExpenseAccountDebit),
    totalAmount: taxCalc.grossAmount,
    mileageDistanceSnapshot,
    mileageRateSnapshot,
    perDiemDaysSnapshot,
    perDiemRateSnapshot,
  };
}

export interface PolicyEvaluationLine {
  lineNumber: number;
  categoryId: string;
  categoryName: string;
  categoryMaxAmount?: DecimalInput | null;
  categoryRequiresReceipt?: boolean;
  expenseDate: string;
  totalAmount: DecimalInput;
  hasReceipt: boolean;
}

export interface ExpensePolicyRules {
  maxSingleExpenseAmount?: DecimalInput | null;
  maxClaimTotalAmount?: DecimalInput | null;
  receiptRequiredAboveAmount?: DecimalInput | null;
  submissionDeadlineDays?: number | null;
  allowedCategoryIds?: string[];
  allowPolicyExceptions?: boolean;
}

export function evaluateExpensePolicyCompliance(params: {
  claimDate: string;
  lines: PolicyEvaluationLine[];
  policy?: ExpensePolicyRules | null;
  checkReceipts: boolean;
}): {
  compliant: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  const policy = params.policy;
  let claimTotal = toDecimal(0);

  const claimDateMs = Date.parse(`${params.claimDate}T00:00:00Z`);

  for (const line of params.lines) {
    const amt = toDecimal(line.totalAmount);
    claimTotal = claimTotal.plus(amt);

    if (line.categoryMaxAmount != null && toDecimal(line.categoryMaxAmount).gt(0)) {
      if (amt.gt(toDecimal(line.categoryMaxAmount))) {
        warnings.push(
          `Line ${line.lineNumber} (${line.categoryName}) exceeds category limit of ${toFixedMoney4(line.categoryMaxAmount)}.`
        );
      }
    }

    if (policy?.maxSingleExpenseAmount != null && toDecimal(policy.maxSingleExpenseAmount).gt(0)) {
      if (amt.gt(toDecimal(policy.maxSingleExpenseAmount))) {
        warnings.push(
          `Line ${line.lineNumber} exceeds policy single-expense limit of ${toFixedMoney4(policy.maxSingleExpenseAmount)}.`
        );
      }
    }

    if (policy?.allowedCategoryIds && policy.allowedCategoryIds.length > 0) {
      if (!policy.allowedCategoryIds.includes(line.categoryId)) {
        warnings.push(
          `Line ${line.lineNumber} uses category ${line.categoryName}, which is outside the policy's allowed categories.`
        );
      }
    }

    if (policy?.submissionDeadlineDays != null && policy.submissionDeadlineDays > 0) {
      const expMs = Date.parse(`${line.expenseDate}T00:00:00Z`);
      if (Number.isFinite(claimDateMs) && Number.isFinite(expMs)) {
        const diffDays = Math.floor((claimDateMs - expMs) / (1000 * 60 * 60 * 24));
        if (diffDays > policy.submissionDeadlineDays) {
          warnings.push(
            `Line ${line.lineNumber} expense date (${line.expenseDate}) exceeds ${policy.submissionDeadlineDays}-day submission deadline.`
          );
        }
      }
    }

    if (params.checkReceipts && !line.hasReceipt) {
      const catNeeds = line.categoryRequiresReceipt === true;
      const polNeeds =
        policy?.receiptRequiredAboveAmount != null &&
        amt.gt(toDecimal(policy.receiptRequiredAboveAmount));
      if (catNeeds || polNeeds) {
        warnings.push(`Line ${line.lineNumber} requires a supporting receipt attachment.`);
      }
    }
  }

  if (policy?.maxClaimTotalAmount != null && toDecimal(policy.maxClaimTotalAmount).gt(0)) {
    if (claimTotal.gt(toDecimal(policy.maxClaimTotalAmount))) {
      warnings.push(
        `Claim total (${toFixedMoney4(claimTotal)}) exceeds policy maximum of ${toFixedMoney4(policy.maxClaimTotalAmount)}.`
      );
    }
  }

  return {
    compliant: warnings.length === 0,
    warnings,
  };
}

export function detectDuplicateExpenseCandidate(
  existingLines: Array<{
    expenseDate: string;
    totalAmount: DecimalInput;
    merchantName?: string | null;
  }>,
  candidateLines: Array<{
    expenseDate: string;
    totalAmount: DecimalInput;
    merchantName?: string | null;
  }>
): boolean {
  const norm = (s?: string | null) => (s ?? "").trim().toLowerCase();
  for (const cand of candidateLines) {
    const cAmt = toDecimal(cand.totalAmount);
    const cMerch = norm(cand.merchantName);
    for (const ex of existingLines) {
      if (
        ex.expenseDate === cand.expenseDate &&
        toDecimal(ex.totalAmount).equals(cAmt) &&
        norm(ex.merchantName) === cMerch
      ) {
        return true;
      }
    }
  }
  return false;
}

export function determineNextApprovalTarget(params: {
  claimedTotalAmount: DecimalInput;
  requireManagerReview: boolean;
  requireFinanceReview: boolean;
  financeReviewThreshold: DecimalInput;
  anyCategoryRequiresApproval: boolean;
}): "MANAGER_REVIEW" | "FINANCE_REVIEW" | "APPROVED" {
  const total = toDecimal(params.claimedTotalAmount);
  const finThresh = toDecimal(params.financeReviewThreshold);

  if (!params.anyCategoryRequiresApproval && !params.requireManagerReview && !params.requireFinanceReview) {
    return "APPROVED";
  }
  if (params.requireManagerReview) {
    return "MANAGER_REVIEW";
  }
  if (params.requireFinanceReview && total.gte(finThresh)) {
    return "FINANCE_REVIEW";
  }
  return "APPROVED";
}

export function computeClaimApprovalAllocation(
  lines: Array<{
    id: string;
    totalAmount: DecimalInput;
    recoverableTaxAmount: DecimalInput;
    nonRecoverableTaxAmount: DecimalInput;
    approvedAmount?: DecimalInput | null;
  }>
) {
  let claimedTotal = toDecimal(0);
  let approvedTotal = toDecimal(0);
  let rejectedTotal = toDecimal(0);
  let approvedRecoverableTax = toDecimal(0);
  let approvedNonRecoverableTax = toDecimal(0);

  const lineResults = lines.map((l) => {
    const total = toDecimal(l.totalAmount);
    const approved = l.approvedAmount != null ? toDecimal(l.approvedAmount) : total;
    if (approved.isNegative() || approved.gt(total)) {
      throw new ValidationError(
        `Approved line amount (${toFixedMoney4(approved)}) must be between 0 and line total (${toFixedMoney4(total)}).`
      );
    }
    const rejected = total.minus(approved);
    const ratio = total.gt(0) ? approved.div(total) : toDecimal(0);
    const recov = toDecimal(l.recoverableTaxAmount)
      .times(ratio)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const nonRecov = toDecimal(l.nonRecoverableTaxAmount)
      .times(ratio)
      .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    claimedTotal = claimedTotal.plus(total);
    approvedTotal = approvedTotal.plus(approved);
    rejectedTotal = rejectedTotal.plus(rejected);
    approvedRecoverableTax = approvedRecoverableTax.plus(recov);
    approvedNonRecoverableTax = approvedNonRecoverableTax.plus(nonRecov);

    const lineStatus: "APPROVED" | "PARTIALLY_APPROVED" | "REJECTED" = approved.isZero()
      ? "REJECTED"
      : approved.lt(total)
        ? "PARTIALLY_APPROVED"
        : "APPROVED";

    return {
      id: l.id,
      approvedAmount: toFixedMoney4(approved),
      rejectedAmount: toFixedMoney4(rejected),
      proRataRecoverableTax: toFixedMoney4(recov),
      proRataNonRecoverableTax: toFixedMoney4(nonRecov),
      proRataNetExpenseDebit: toFixedMoney4(approved.minus(recov)),
      lineStatus,
    };
  });

  if (approvedTotal.lte(0)) {
    throw new ValidationError("Approved claim total must be greater than zero; use rejection instead.");
  }

  const claimStatus: ExpenseClaimStatus = rejectedTotal.gt(0) ? "PARTIALLY_APPROVED" : "APPROVED";

  return {
    claimStatus,
    claimedTotalAmount: toFixedMoney4(claimedTotal),
    approvedTotalAmount: toFixedMoney4(approvedTotal),
    rejectedTotalAmount: toFixedMoney4(rejectedTotal),
    recoverableTaxTotal: toFixedMoney4(approvedRecoverableTax),
    nonRecoverableTaxTotal: toFixedMoney4(approvedNonRecoverableTax),
    lineResults,
  };
}

export const ALLOWED_EXPENSE_CLAIM_TRANSITIONS: Record<ExpenseClaimStatus, ExpenseClaimStatus[]> = {
  DRAFT: ["SUBMITTED", "MANAGER_REVIEW", "FINANCE_REVIEW", "APPROVED", "CANCELLED"],
  SUBMITTED: ["MANAGER_REVIEW", "FINANCE_REVIEW", "APPROVED", "PARTIALLY_APPROVED", "REJECTED", "DRAFT", "CANCELLED"],
  MANAGER_REVIEW: ["FINANCE_REVIEW", "APPROVED", "PARTIALLY_APPROVED", "REJECTED", "DRAFT"],
  FINANCE_REVIEW: ["APPROVED", "PARTIALLY_APPROVED", "REJECTED"],
  APPROVED: ["POSTED", "CANCELLED"],
  PARTIALLY_APPROVED: ["POSTED", "CANCELLED"],
  REJECTED: ["DRAFT", "SUBMITTED", "MANAGER_REVIEW", "FINANCE_REVIEW", "CANCELLED"],
  POSTED: ["REIMBURSEMENT_PENDING", "REIMBURSED", "CLOSED", "CANCELLED"],
  REIMBURSEMENT_PENDING: ["REIMBURSED", "POSTED"],
  REIMBURSED: ["CLOSED", "REIMBURSEMENT_PENDING"],
  CLOSED: [],
  CANCELLED: [],
};

export function assertValidExpenseClaimTransition(
  from: ExpenseClaimStatus,
  to: ExpenseClaimStatus
) {
  if (!ALLOWED_EXPENSE_CLAIM_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid expense claim transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_EMPLOYEE_ADVANCE_TRANSITIONS: Record<
  EmployeeAdvanceStatus,
  EmployeeAdvanceStatus[]
> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "REJECTED", "CANCELLED"],
  APPROVED: ["DISBURSEMENT_PENDING", "DISBURSED", "CANCELLED"],
  DISBURSEMENT_PENDING: ["DISBURSED", "CANCELLED"],
  DISBURSED: ["PARTIALLY_SETTLED", "SETTLED", "REVERSED"],
  PARTIALLY_SETTLED: ["PARTIALLY_SETTLED", "SETTLED"],
  SETTLED: [],
  REJECTED: ["DRAFT", "CANCELLED"],
  CANCELLED: [],
  REVERSED: [],
};

export function assertValidEmployeeAdvanceTransition(
  from: EmployeeAdvanceStatus,
  to: EmployeeAdvanceStatus
) {
  if (!ALLOWED_EMPLOYEE_ADVANCE_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid employee advance transition: ${from} -> ${to}.`);
  }
}
