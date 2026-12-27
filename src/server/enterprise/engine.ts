import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { PayrollRunStatus, RecurrenceFrequency } from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

// ---------------------------------------------------------------------------
// WORKSTREAM A: PAYROLL ENGINE
// ---------------------------------------------------------------------------

export function calculateEmployeePayslip(params: {
  basicSalary: DecimalInput;
  allowancesAmount?: DecimalInput;
  deductionsAmount?: DecimalInput;
  taxWithholdingPercent?: DecimalInput;
  employerContributionPercent?: DecimalInput;
}) {
  const basic = toDecimal(params.basicSalary);
  const allowances = toDecimal(params.allowancesAmount ?? 0);
  const deductions = toDecimal(params.deductionsAmount ?? 0);
  const taxPct = toDecimal(params.taxWithholdingPercent ?? 0);
  const empPct = toDecimal(params.employerContributionPercent ?? 0);

  if (basic.lt(0) || allowances.lt(0) || deductions.lt(0)) {
    throw new ValidationError("Payroll amounts cannot be negative.");
  }
  if (taxPct.lt(0) || taxPct.gt(100) || empPct.lt(0) || empPct.gt(100)) {
    throw new ValidationError("Payroll percentage rates must be between 0 and 100.");
  }

  const grossPay = basic.plus(allowances).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const taxWithheld = grossPay.times(taxPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const netPay = grossPay.minus(deductions).minus(taxWithheld).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (netPay.isNegative()) {
    throw new ValidationError("Net pay cannot be negative after deductions and tax withholding.");
  }
  const employerContribution = grossPay
    .times(empPct)
    .div(100)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    basicSalary: toFixedMoney4(basic),
    allowancesAmount: toFixedMoney4(allowances),
    grossPay: toFixedMoney4(grossPay),
    deductionsAmount: toFixedMoney4(deductions),
    taxWithheld: toFixedMoney4(taxWithheld),
    netPay: toFixedMoney4(netPay),
    employerContribution: toFixedMoney4(employerContribution),
  };
}

export const ALLOWED_PAYROLL_RUN_TRANSITIONS: Record<PayrollRunStatus, PayrollRunStatus[]> = {
  DRAFT: ["CALCULATED", "CANCELLED"],
  CALCULATED: ["APPROVED", "CANCELLED"],
  APPROVED: ["FINALIZED", "CANCELLED"],
  FINALIZED: ["PAID", "REVERSED"],
  PAID: [],
  REVERSED: [],
  CANCELLED: [],
};

export function assertValidPayrollRunTransition(from: PayrollRunStatus, to: PayrollRunStatus) {
  if (!ALLOWED_PAYROLL_RUN_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid payroll run transition: ${from} -> ${to}.`);
  }
}

// ---------------------------------------------------------------------------
// WORKSTREAM B: MULTI-CURRENCY & FX ENGINE
// ---------------------------------------------------------------------------

export function convertForeignAmount(params: {
  foreignAmount: DecimalInput;
  exchangeRate: DecimalInput;
  decimals?: number;
}): string {
  const amt = toDecimal(params.foreignAmount);
  const rate = toDecimal(params.exchangeRate);
  if (rate.lte(0)) {
    throw new ValidationError("Exchange rate must be greater than zero.");
  }
  const dp = params.decimals ?? 4;
  return amt.times(rate).toDecimalPlaces(dp, Decimal.ROUND_HALF_UP).toFixed(dp);
}

export function calculateRealizedFxGainLoss(params: {
  foreignAmount: DecimalInput;
  bookingRate: DecimalInput;
  settlementRate: DecimalInput;
  side: "RECEIVABLE" | "PAYABLE";
}) {
  const fx = toDecimal(params.foreignAmount);
  const bookAmt = fx.times(toDecimal(params.bookingRate)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const settleAmt = fx
    .times(toDecimal(params.settlementRate))
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  // For receivable: higher settlement rate = FX gain. For payable: lower settlement rate = FX gain.
  const gainLoss =
    params.side === "RECEIVABLE" ? settleAmt.minus(bookAmt) : bookAmt.minus(settleAmt);

  return {
    bookedFunctionalAmount: toFixedMoney4(bookAmt),
    settledFunctionalAmount: toFixedMoney4(settleAmt),
    realizedGainLoss: toFixedMoney4(gainLoss), // positive = gain, negative = loss
    isGain: gainLoss.gt(0),
    isLoss: gainLoss.lt(0),
  };
}

export function calculateUnrealizedFxRevaluation(params: {
  foreignBalance: DecimalInput;
  carryingFunctionalAmount: DecimalInput;
  closingRate: DecimalInput;
}) {
  const fxBal = toDecimal(params.foreignBalance);
  const carrying = toDecimal(params.carryingFunctionalAmount);
  const rate = toDecimal(params.closingRate);
  if (rate.lte(0)) {
    throw new ValidationError("Closing exchange rate must be greater than zero.");
  }
  const revalued = fxBal.times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const unrealizedGainLoss = revalued.minus(carrying).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    foreignBalance: toFixedMoney4(fxBal),
    carryingFunctionalAmount: toFixedMoney4(carrying),
    revaluedFunctionalAmount: toFixedMoney4(revalued),
    unrealizedGainLoss: toFixedMoney4(unrealizedGainLoss),
  };
}

// ---------------------------------------------------------------------------
// WORKSTREAM C: PROJECT ACCOUNTING & JOB COSTING ENGINE
// ---------------------------------------------------------------------------

export function calculateTimesheetAmounts(params: {
  hours: DecimalInput;
  billingRate: DecimalInput;
  costRate: DecimalInput;
  isBillable: boolean;
}) {
  const hrs = toDecimal(params.hours);
  const bRate = toDecimal(params.billingRate);
  const cRate = toDecimal(params.costRate);
  if (hrs.lte(0) || hrs.gt(24)) {
    throw new ValidationError("Timesheet hours must be > 0 and <= 24 per entry.");
  }
  if (bRate.lt(0) || cRate.lt(0)) {
    throw new ValidationError("Timesheet rates cannot be negative.");
  }

  const billableAmount = params.isBillable
    ? hrs.times(bRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    : toDecimal(0);
  const laborCostAmount = hrs.times(cRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    hours: hrs.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2),
    billableAmount: toFixedMoney4(billableAmount),
    laborCostAmount: toFixedMoney4(laborCostAmount),
  };
}

export function calculateProjectProfitability(params: {
  budgetAmount: DecimalInput;
  estimatedCost: DecimalInput;
  revenue: DecimalInput;
  directLabor: DecimalInput;
  directMaterial: DecimalInput;
  directExpenses: DecimalInput;
  overhead: DecimalInput;
}) {
  const revenue = toDecimal(params.revenue);
  const totalActualCost = toDecimal(params.directLabor)
    .plus(toDecimal(params.directMaterial))
    .plus(toDecimal(params.directExpenses))
    .plus(toDecimal(params.overhead));
  const grossProfit = revenue.minus(totalActualCost);
  const marginPercent = revenue.gt(0)
    ? grossProfit.div(revenue).times(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)
    : "0.00";
  const costToComplete = Decimal.max(
    toDecimal(0),
    toDecimal(params.estimatedCost).minus(totalActualCost)
  );
  const budgetVariance = toDecimal(params.budgetAmount).minus(totalActualCost);

  return {
    revenue: toFixedMoney4(revenue),
    totalActualCost: toFixedMoney4(totalActualCost),
    grossProfit: toFixedMoney4(grossProfit),
    marginPercent,
    costToComplete: toFixedMoney4(costToComplete),
    budgetVariance: toFixedMoney4(budgetVariance),
  };
}

// ---------------------------------------------------------------------------
// WORKSTREAM D: RECURRING SCHEDULE ENGINE
// ---------------------------------------------------------------------------

export function computeNextRecurrenceDate(params: {
  currentDate: string; // YYYY-MM-DD
  frequency: RecurrenceFrequency;
  intervalCount?: number;
}): string {
  const interval = Math.max(1, params.intervalCount ?? 1);
  const d = new Date(`${params.currentDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    throw new ValidationError("Invalid recurrence date format.");
  }

  switch (params.frequency) {
    case "DAILY":
      d.setUTCDate(d.getUTCDate() + interval);
      break;
    case "WEEKLY":
      d.setUTCDate(d.getUTCDate() + interval * 7);
      break;
    case "MONTHLY":
      d.setUTCMonth(d.getUTCMonth() + interval);
      break;
    case "QUARTERLY":
      d.setUTCMonth(d.getUTCMonth() + interval * 3);
      break;
    case "YEARLY":
      d.setUTCFullYear(d.getUTCFullYear() + interval);
      break;
  }

  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// WORKSTREAM E: CONSOLIDATION & TRANSLATION ENGINE
// ---------------------------------------------------------------------------

export function aggregateConsolidatedCategoryTotals(params: {
  memberBalances: Array<{
    assets: DecimalInput;
    liabilities: DecimalInput;
    equity: DecimalInput;
    income: DecimalInput;
    expenses: DecimalInput;
    closingRate: DecimalInput;
    averageRate: DecimalInput;
    ownershipPercent?: DecimalInput;
  }>;
  eliminations: Array<{
    accountCategory: string;
    amount: DecimalInput;
  }>;
}) {
  let assets = toDecimal(0);
  let liabilities = toDecimal(0);
  let equity = toDecimal(0);
  let income = toDecimal(0);
  let expenses = toDecimal(0);

  for (const m of params.memberBalances) {
    const close = toDecimal(m.closingRate);
    const avg = toDecimal(m.averageRate);
    assets = assets.plus(toDecimal(m.assets).times(close));
    liabilities = liabilities.plus(toDecimal(m.liabilities).times(close));
    equity = equity.plus(toDecimal(m.equity).times(close));
    income = income.plus(toDecimal(m.income).times(avg));
    expenses = expenses.plus(toDecimal(m.expenses).times(avg));
  }

  for (const e of params.eliminations) {
    const amt = toDecimal(e.amount);
    if (e.accountCategory === "ASSET") assets = assets.minus(amt);
    else if (e.accountCategory === "LIABILITY") liabilities = liabilities.minus(amt);
    else if (e.accountCategory === "EQUITY") equity = equity.minus(amt);
    else if (e.accountCategory === "INCOME") income = income.minus(amt);
    else if (e.accountCategory === "EXPENSE") expenses = expenses.minus(amt);
  }

  const netIncome = income.minus(expenses);
  const translationReserve = assets.minus(liabilities).minus(equity).minus(netIncome);

  return {
    assets: toFixedMoney4(assets),
    liabilities: toFixedMoney4(liabilities),
    equity: toFixedMoney4(equity),
    income: toFixedMoney4(income),
    expenses: toFixedMoney4(expenses),
    netIncome: toFixedMoney4(netIncome),
    translationReserve: toFixedMoney4(translationReserve),
  };
}

// ---------------------------------------------------------------------------
// WORKSTREAM F: DETERMINISTIC CASH-FLOW FORECAST ENGINE
// ---------------------------------------------------------------------------

export function computeDeterministicCashForecast(params: {
  openingCash: DecimalInput;
  expectedReceivables: DecimalInput;
  expectedPayables: DecimalInput;
  upcomingPayroll: DecimalInput;
  recurringNetFlow?: DecimalInput;
}) {
  const opening = toDecimal(params.openingCash);
  const inflow = toDecimal(params.expectedReceivables);
  const outflow = toDecimal(params.expectedPayables).plus(toDecimal(params.upcomingPayroll));
  const recurring = toDecimal(params.recurringNetFlow ?? 0);
  const netChange = inflow.minus(outflow).plus(recurring);
  const projectedClosingCash = opening.plus(netChange);

  return {
    openingCash: toFixedMoney4(opening),
    projectedInflows: toFixedMoney4(inflow),
    projectedOutflows: toFixedMoney4(outflow),
    recurringNetFlow: toFixedMoney4(recurring),
    netChange: toFixedMoney4(netChange),
    projectedClosingCash: toFixedMoney4(projectedClosingCash),
  };
}
