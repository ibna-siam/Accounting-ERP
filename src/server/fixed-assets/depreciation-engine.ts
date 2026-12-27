import type { DepreciationMethod } from "@/lib/db/schema";
import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { JournalLineInput } from "@/server/accounting/posting-service";

export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface PeriodDepreciationInput {
  capitalizedCost: string | number;
  residualValue: string | number;
  accumulatedDepreciation: string | number;
  usefulLifeMonths: number;
  depreciationMethod: DepreciationMethod;
  decliningRatePercent?: string | number | null;
  prorationPolicy?: "FULL_MONTH" | "EXACT_DAYS";
  depreciationStartDate: string; // YYYY-MM-DD
  periodYear: number;
  periodMonth: number; // 1..12
}

/**
 * Deterministic monthly depreciation calculator using exact decimal.js arithmetic.
 * - Strictly enforces residual-value floor: closing NBV never drops below residualValue.
 * - Supports STRAIGHT_LINE, DECLINING_BALANCE, and DOUBLE_DECLINING_BALANCE.
 * - Supports leap-year-aware EXACT_DAYS proration in the first month of depreciation.
 */
export function calculatePeriodDepreciation(input: PeriodDepreciationInput): {
  openingCarryingAmount: string;
  depreciationExpense: string;
  closingAccumulatedDepreciation: string;
  closingCarryingAmount: string;
  isFullyDepreciated: boolean;
} {
  const cost = toDecimal(input.capitalizedCost);
  const residual = toDecimal(input.residualValue);
  const accDepr = toDecimal(input.accumulatedDepreciation);

  if (cost.lte(0)) throw new ValidationError("Capitalized cost must be greater than zero.");
  if (residual.isNegative()) throw new ValidationError("Residual value cannot be negative.");
  if (residual.gt(cost)) throw new ValidationError("Residual value cannot exceed capitalized cost.");
  if (!Number.isInteger(input.usefulLifeMonths) || input.usefulLifeMonths <= 0) {
    throw new ValidationError("Useful life (months) must be a positive integer.");
  }

  const openingNbv = cost.minus(accDepr);
  const maxRemainingDepreciable = openingNbv.minus(residual);

  if (maxRemainingDepreciable.lte(0)) {
    return {
      openingCarryingAmount: toFixedMoney4(openingNbv),
      depreciationExpense: "0.0000",
      closingAccumulatedDepreciation: toFixedMoney4(accDepr),
      closingCarryingAmount: toFixedMoney4(openingNbv),
      isFullyDepreciated: true,
    };
  }

  const [startY, startM, startD] = input.depreciationStartDate.split("-").map(Number);
  if (input.periodYear < startY || (input.periodYear === startY && input.periodMonth < startM)) {
    return {
      openingCarryingAmount: toFixedMoney4(openingNbv),
      depreciationExpense: "0.0000",
      closingAccumulatedDepreciation: toFixedMoney4(accDepr),
      closingCarryingAmount: toFixedMoney4(openingNbv),
      isFullyDepreciated: false,
    };
  }

  let rawMonthly: Decimal;
  const depreciableBase = cost.minus(residual);
  const usefulLifeYears = toDecimal(input.usefulLifeMonths).div(12);

  if (input.depreciationMethod === "STRAIGHT_LINE") {
    rawMonthly = depreciableBase.div(input.usefulLifeMonths);
  } else if (input.depreciationMethod === "DOUBLE_DECLINING_BALANCE") {
    // Annual rate = 2 / usefulLifeYears => Monthly rate = 2 / usefulLifeMonths
    const monthlyRate = toDecimal(2).div(input.usefulLifeMonths);
    rawMonthly = openingNbv.mul(monthlyRate);
  } else {
    // DECLINING_BALANCE with explicit annual rate % (defaulting to 100% / usefulLifeYears)
    const annualRatePct = input.decliningRatePercent
      ? toDecimal(input.decliningRatePercent)
      : toDecimal(100).div(usefulLifeYears);
    if (annualRatePct.lte(0) || annualRatePct.gt(100)) {
      throw new ValidationError("Declining balance annual rate must be between 0 and 100%.");
    }
    rawMonthly = openingNbv.mul(annualRatePct).div(100).div(12);
  }

  // First-month proration if EXACT_DAYS policy is selected
  if (
    input.prorationPolicy === "EXACT_DAYS" &&
    input.periodYear === startY &&
    input.periodMonth === startM &&
    startD > 1
  ) {
    const totalDays = daysInCalendarMonth(input.periodYear, input.periodMonth);
    const activeDays = Math.max(1, totalDays - startD + 1);
    rawMonthly = rawMonthly.mul(activeDays).div(totalDays);
  }

  let expense = rawMonthly.toDecimalPlaces(4);
  if (expense.gt(maxRemainingDepreciable)) {
    expense = maxRemainingDepreciable.toDecimalPlaces(4);
  }

  const closingAcc = accDepr.plus(expense).toDecimalPlaces(4);
  const closingNbv = cost.minus(closingAcc).toDecimalPlaces(4);

  return {
    openingCarryingAmount: toFixedMoney4(openingNbv),
    depreciationExpense: toFixedMoney4(expense),
    closingAccumulatedDepreciation: toFixedMoney4(closingAcc),
    closingCarryingAmount: toFixedMoney4(closingNbv),
    isFullyDepreciated: closingNbv.lte(residual),
  };
}

export interface DepreciationScheduleRow {
  periodKey: string;
  openingCarryingAmount: string;
  depreciationExpense: string;
  accumulatedDepreciation: string;
  closingCarryingAmount: string;
  remainingMonths: number;
}

export function generateDepreciationSchedule(params: {
  capitalizedCost: string | number;
  residualValue: string | number;
  usefulLifeMonths: number;
  depreciationMethod: DepreciationMethod;
  decliningRatePercent?: string | number | null;
  prorationPolicy?: "FULL_MONTH" | "EXACT_DAYS";
  depreciationStartDate: string;
}): DepreciationScheduleRow[] {
  const [startY, startM] = params.depreciationStartDate.split("-").map(Number);
  const rows: DepreciationScheduleRow[] = [];
  let accDepr = "0.0000";
  let y = startY;
  let m = startM;

  const maxIterations = params.usefulLifeMonths + 24; // Safety bound for prorated/declining tail
  for (let i = 0; i < maxIterations; i++) {
    const step = calculatePeriodDepreciation({
      capitalizedCost: params.capitalizedCost,
      residualValue: params.residualValue,
      accumulatedDepreciation: accDepr,
      usefulLifeMonths: params.usefulLifeMonths,
      depreciationMethod: params.depreciationMethod,
      decliningRatePercent: params.decliningRatePercent,
      prorationPolicy: params.prorationPolicy,
      depreciationStartDate: params.depreciationStartDate,
      periodYear: y,
      periodMonth: m,
    });

    if (toDecimal(step.depreciationExpense).isZero()) break;

    rows.push({
      periodKey: `${y}-${String(m).padStart(2, "0")}`,
      openingCarryingAmount: step.openingCarryingAmount,
      depreciationExpense: step.depreciationExpense,
      accumulatedDepreciation: step.closingAccumulatedDepreciation,
      closingCarryingAmount: step.closingCarryingAmount,
      remainingMonths: Math.max(0, params.usefulLifeMonths - (i + 1)),
    });

    accDepr = step.closingAccumulatedDepreciation;
    if (step.isFullyDepreciated) break;

    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  return rows;
}

export function buildDirectAcquisitionJournalLines(params: {
  assetAccountId: string;
  creditAccountId: string; // Cash/Bank or AP
  assetCode: string;
  assetName: string;
  cost: string | number;
}): JournalLineInput[] {
  const amt = toDecimal(params.cost);
  if (amt.lte(0)) throw new ValidationError("Acquisition cost must be greater than zero.");
  const fixed = toFixedMoney4(amt);
  return [
    {
      accountId: params.assetAccountId,
      description: `Capitalize Fixed Asset ${params.assetCode} — ${params.assetName}`,
      debitAmount: fixed,
      creditAmount: "0.0000",
      reference: params.assetCode,
    },
    {
      accountId: params.creditAccountId,
      description: `Fixed Asset Acquisition Funding ${params.assetCode}`,
      debitAmount: "0.0000",
      creditAmount: fixed,
      reference: params.assetCode,
    },
  ];
}

export function buildDepreciationJournalLines(params: {
  periodKey: string;
  items: Array<{
    assetCode: string;
    depreciationExpenseAccountId: string;
    accumulatedDepreciationAccountId: string;
    depreciationAmount: string;
  }>;
}): JournalLineInput[] {
  const expenseByAcc = new Map<string, Decimal>();
  const accDeprByAcc = new Map<string, Decimal>();

  for (const item of params.items) {
    const amt = toDecimal(item.depreciationAmount);
    if (amt.lte(0)) continue;
    expenseByAcc.set(
      item.depreciationExpenseAccountId,
      (expenseByAcc.get(item.depreciationExpenseAccountId) ?? toDecimal(0)).plus(amt)
    );
    accDeprByAcc.set(
      item.accumulatedDepreciationAccountId,
      (accDeprByAcc.get(item.accumulatedDepreciationAccountId) ?? toDecimal(0)).plus(amt)
    );
  }

  const lines: JournalLineInput[] = [];
  for (const [accId, amt] of expenseByAcc.entries()) {
    lines.push({
      accountId: accId,
      description: `Depreciation Expense — Period ${params.periodKey}`,
      debitAmount: toFixedMoney4(amt),
      creditAmount: "0.0000",
      reference: `DEPR-${params.periodKey}`,
    });
  }
  for (const [accId, amt] of accDeprByAcc.entries()) {
    lines.push({
      accountId: accId,
      description: `Accumulated Depreciation — Period ${params.periodKey}`,
      debitAmount: "0.0000",
      creditAmount: toFixedMoney4(amt),
      reference: `DEPR-${params.periodKey}`,
    });
  }

  if (lines.length < 2) {
    throw new ValidationError("No depreciable amount to post for this period.");
  }

  return lines;
}

/**
 * Balanced GL journal lines for Fixed Asset Disposal or Write-Off:
 *   Net Book Value = Cost - Accumulated Depreciation
 *   Gain / (Loss)  = Proceeds - Net Book Value
 *   Dr Cash/Bank/Receivable (Proceeds, if > 0)
 *   Dr Accumulated Depreciation (if > 0)
 *   Dr Loss on Disposal (if Loss > 0)
 *   Cr Fixed Asset Cost
 *   Cr Gain on Disposal (if Gain > 0)
 */
export function buildDisposalJournalLines(params: {
  assetCode: string;
  assetName: string;
  capitalizedCost: string | number;
  accumulatedDepreciation: string | number;
  proceeds: string | number;
  assetAccountId: string;
  accumulatedDepreciationAccountId: string;
  proceedsAccountId?: string | null;
  disposalGainAccountId: string;
  disposalLossAccountId: string;
}): {
  netBookValue: string;
  gainOrLoss: string;
  lines: JournalLineInput[];
} {
  const cost = toDecimal(params.capitalizedCost);
  const accDepr = toDecimal(params.accumulatedDepreciation);
  const proceeds = toDecimal(params.proceeds);

  if (proceeds.isNegative()) throw new ValidationError("Disposal proceeds cannot be negative.");
  if (proceeds.gt(0) && !params.proceedsAccountId) {
    throw new ValidationError("A Cash/Bank or Receivable proceeds account is required when disposal proceeds > 0.");
  }

  const nbv = cost.minus(accDepr).toDecimalPlaces(4);
  const gainOrLoss = proceeds.minus(nbv).toDecimalPlaces(4);

  const lines: JournalLineInput[] = [];

  if (proceeds.gt(0) && params.proceedsAccountId) {
    lines.push({
      accountId: params.proceedsAccountId,
      description: `Disposal Proceeds — ${params.assetCode} (${params.assetName})`,
      debitAmount: toFixedMoney4(proceeds),
      creditAmount: "0.0000",
      reference: params.assetCode,
    });
  }

  if (accDepr.gt(0)) {
    lines.push({
      accountId: params.accumulatedDepreciationAccountId,
      description: `Derecognize Accumulated Depreciation — ${params.assetCode}`,
      debitAmount: toFixedMoney4(accDepr),
      creditAmount: "0.0000",
      reference: params.assetCode,
    });
  }

  if (gainOrLoss.lt(0)) {
    lines.push({
      accountId: params.disposalLossAccountId,
      description: `Loss on Disposal — ${params.assetCode}`,
      debitAmount: toFixedMoney4(gainOrLoss.abs()),
      creditAmount: "0.0000",
      reference: params.assetCode,
    });
  }

  // Credit Fixed Asset Cost
  lines.push({
    accountId: params.assetAccountId,
    description: `Derecognize Fixed Asset Cost — ${params.assetCode}`,
    debitAmount: "0.0000",
    creditAmount: toFixedMoney4(cost),
    reference: params.assetCode,
  });

  if (gainOrLoss.gt(0)) {
    lines.push({
      accountId: params.disposalGainAccountId,
      description: `Gain on Disposal — ${params.assetCode}`,
      debitAmount: "0.0000",
      creditAmount: toFixedMoney4(gainOrLoss),
      reference: params.assetCode,
    });
  }

  return {
    netBookValue: toFixedMoney4(nbv),
    gainOrLoss: toFixedMoney4(gainOrLoss),
    lines,
  };
}
