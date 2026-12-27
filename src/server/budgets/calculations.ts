import type { BudgetStatus } from "@/lib/db/schema";
import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import { parseRawCsvLines } from "@/server/banking/csv-parser";

export interface PeriodAllocationItem {
  periodKey: string;
  amount: string;
}

/**
 * Generates YYYY-MM period keys for a 12-month fiscal year starting at startDate (YYYY-MM-DD).
 */
export function buildFiscalPeriodKeys(startDate: string, months = 12): string[] {
  const [y, m] = startDate.split("-").map(Number);
  const keys: string[] = [];
  let curY = y;
  let curM = m;
  for (let i = 0; i < months; i++) {
    keys.push(`${curY}-${String(curM).padStart(2, "0")}`);
    curM++;
    if (curM > 12) {
      curM = 1;
      curY++;
    }
  }
  return keys;
}

/**
 * Equal monthly allocation with exact rounding reconciliation:
 * Any sub-cent remainder is absorbed into the final period so sum(periods) === annualTotal exactly.
 */
export function allocateEqual(annualTotal: string | number, periodKeys: string[]): PeriodAllocationItem[] {
  if (periodKeys.length === 0) throw new ValidationError("At least one period is required.");
  const total = toDecimal(annualTotal);
  const n = periodKeys.length;
  const base = total.div(n).toDecimalPlaces(4);
  let allocated = toDecimal(0);

  return periodKeys.map((periodKey, idx) => {
    if (idx === n - 1) {
      const remainder = total.minus(allocated).toDecimalPlaces(4);
      return { periodKey, amount: toFixedMoney4(remainder) };
    }
    allocated = allocated.plus(base);
    return { periodKey, amount: toFixedMoney4(base) };
  });
}

/**
 * Percentage-based allocation. Percentages must sum to exactly 100.0000%.
 * Final period absorbs rounding remainder so sum(periods) === annualTotal exactly.
 */
export function allocateByPercentages(
  annualTotal: string | number,
  periodKeys: string[],
  percentages: Array<string | number>
): PeriodAllocationItem[] {
  if (periodKeys.length !== percentages.length || periodKeys.length === 0) {
    throw new ValidationError("Period keys and percentages must have equal non-zero lengths.");
  }
  const total = toDecimal(annualTotal);
  let pctSum = toDecimal(0);
  const pctDecs = percentages.map((p) => {
    const d = toDecimal(p);
    if (d.isNegative()) throw new ValidationError("Allocation percentages cannot be negative.");
    pctSum = pctSum.plus(d);
    return d;
  });

  if (!pctSum.toDecimalPlaces(4).equals(toDecimal(100))) {
    throw new ValidationError(`Allocation percentages must sum to 100% (got ${pctSum.toFixed(4)}%).`);
  }

  let allocated = toDecimal(0);
  return periodKeys.map((periodKey, idx) => {
    if (idx === periodKeys.length - 1) {
      return { periodKey, amount: toFixedMoney4(total.minus(allocated).toDecimalPlaces(4)) };
    }
    const share = total.mul(pctDecs[idx]).div(100).toDecimalPlaces(4);
    allocated = allocated.plus(share);
    return { periodKey, amount: toFixedMoney4(share) };
  });
}

/**
 * Deterministic weighted allocation (for seasonal or historical actual-based distributions).
 * Reconciles exactly to annualTotal.
 */
export function allocateByWeights(
  annualTotal: string | number,
  periodKeys: string[],
  weights: Array<string | number>
): PeriodAllocationItem[] {
  if (periodKeys.length !== weights.length || periodKeys.length === 0) {
    throw new ValidationError("Period keys and weights must have equal non-zero lengths.");
  }
  const weightDecs = weights.map((w) => {
    const d = toDecimal(w);
    if (d.isNegative()) throw new ValidationError("Allocation weights cannot be negative.");
    return d;
  });
  const totalWeight = weightDecs.reduce((acc, d) => acc.plus(d), toDecimal(0));
  if (totalWeight.lte(0)) {
    return allocateEqual(annualTotal, periodKeys);
  }

  const total = toDecimal(annualTotal);
  let allocated = toDecimal(0);
  return periodKeys.map((periodKey, idx) => {
    if (idx === periodKeys.length - 1) {
      return { periodKey, amount: toFixedMoney4(total.minus(allocated).toDecimalPlaces(4)) };
    }
    const share = total.mul(weightDecs[idx]).div(totalWeight).toDecimalPlaces(4);
    allocated = allocated.plus(share);
    return { periodKey, amount: toFixedMoney4(share) };
  });
}

const VALID_BUDGET_TRANSITIONS: Record<BudgetStatus, BudgetStatus[]> = {
  DRAFT: ["SUBMITTED", "ARCHIVED"],
  SUBMITTED: ["APPROVED", "REJECTED"],
  REJECTED: ["DRAFT", "ARCHIVED"],
  APPROVED: ["PUBLISHED", "DRAFT"],
  PUBLISHED: ["ARCHIVED"],
  ARCHIVED: [],
};

export function assertValidBudgetTransition(from: BudgetStatus, to: BudgetStatus) {
  if (!VALID_BUDGET_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid budget status transition: ${from} -> ${to}`);
  }
}

export type VarianceFavourability = "FAVORABLE" | "UNFAVORABLE" | "NEUTRAL";
export type BudgetThresholdStatus = "WITHIN" | "APPROACHING" | "CRITICAL" | "OVER_BUDGET";

/**
 * Account-category-aware Budget-versus-Actual variance evaluation.
 * - INCOME: Actual >= Budget is FAVORABLE; Actual < Budget is UNFAVORABLE.
 * - EXPENSE (or other debit-normal cost accounts): Actual <= Budget is FAVORABLE; Actual > Budget is UNFAVORABLE.
 * - Zero-budget safe (no division by zero).
 */
export function evaluateBudgetVariance(params: {
  accountCategory: string;
  budgetAmount: string | number;
  actualAmount: string | number;
  warningThresholdPercent?: string | number;
  criticalThresholdPercent?: string | number;
}): {
  budget: string;
  actual: string;
  variance: string; // Actual - Budget
  variancePercent: string | null;
  remaining: string; // Budget - Actual
  utilizationPercent: string | null;
  favorability: VarianceFavourability;
  thresholdStatus: BudgetThresholdStatus;
} {
  const budget = toDecimal(params.budgetAmount);
  const actual = toDecimal(params.actualAmount);
  const variance = actual.minus(budget).toDecimalPlaces(4);
  const remaining = budget.minus(actual).toDecimalPlaces(4);
  const warnPct = toDecimal(params.warningThresholdPercent ?? 80);
  const critPct = toDecimal(params.criticalThresholdPercent ?? 95);

  const hasBudget = !budget.isZero();
  const variancePercent = hasBudget ? variance.div(budget.abs()).mul(100).toFixed(2) : null;
  const utilizationDec = budget.gt(0) ? actual.div(budget).mul(100) : null;
  const utilizationPercent = utilizationDec ? utilizationDec.toFixed(2) : null;

  let favorability: VarianceFavourability = "NEUTRAL";
  if (!variance.isZero()) {
    if (params.accountCategory === "INCOME") {
      favorability = variance.gt(0) ? "FAVORABLE" : "UNFAVORABLE";
    } else {
      favorability = variance.lt(0) ? "FAVORABLE" : "UNFAVORABLE";
    }
  }

  let thresholdStatus: BudgetThresholdStatus = "WITHIN";
  if (params.accountCategory !== "INCOME") {
    if (budget.gt(0) && actual.gt(budget)) {
      thresholdStatus = "OVER_BUDGET";
    } else if (budget.isZero() && actual.gt(0)) {
      thresholdStatus = "OVER_BUDGET";
    } else if (utilizationDec && utilizationDec.gte(critPct)) {
      thresholdStatus = "CRITICAL";
    } else if (utilizationDec && utilizationDec.gte(warnPct)) {
      thresholdStatus = "APPROACHING";
    }
  }

  return {
    budget: toFixedMoney4(budget),
    actual: toFixedMoney4(actual),
    variance: toFixedMoney4(variance),
    variancePercent,
    remaining: toFixedMoney4(remaining),
    utilizationPercent,
    favorability,
    thresholdStatus,
  };
}

export interface ParsedBudgetCsvRow {
  rowNumber: number;
  accountCode: string;
  periodKey: string;
  amount: string;
  department: string;
  notes: string | null;
}

export function parseBudgetCsv(csvText: string): {
  rows: ParsedBudgetCsvRow[];
  errors: Array<{ row: number; message: string }>;
} {
  const raw = parseRawCsvLines(csvText);
  if (raw.length < 2) {
    throw new ValidationError("Budget CSV must contain a header row and at least one data row.");
  }
  const headers = raw[0].map((h) => h.toLowerCase());
  const codeIdx = headers.findIndex((h) => h === "accountcode" || h === "account_code" || h === "code");
  const periodIdx = headers.findIndex((h) => h === "period" || h === "periodkey" || h === "period_key");
  const amtIdx = headers.findIndex((h) => h === "amount" || h === "budgetamount" || h === "budget_amount");
  const deptIdx = headers.findIndex((h) => h === "department");
  const notesIdx = headers.findIndex((h) => h === "notes");

  if (codeIdx < 0 || periodIdx < 0 || amtIdx < 0) {
    throw new ValidationError("CSV must contain AccountCode, Period (YYYY-MM), and Amount columns.");
  }

  const rows: ParsedBudgetCsvRow[] = [];
  const errors: Array<{ row: number; message: string }> = [];
  const seen = new Set<string>();

  for (let i = 1; i < raw.length; i++) {
    const cells = raw[i];
    const accountCode = (cells[codeIdx] ?? "").trim();
    const periodKey = (cells[periodIdx] ?? "").trim();
    const amtRaw = (cells[amtIdx] ?? "").replace(/[$,\s]/g, "").trim();
    const department = deptIdx >= 0 ? (cells[deptIdx] ?? "").trim() : "";
    const notes = notesIdx >= 0 && cells[notesIdx] ? cells[notesIdx].trim() : null;

    if (!accountCode) {
      errors.push({ row: i + 1, message: "Missing AccountCode." });
      continue;
    }
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      errors.push({ row: i + 1, message: `Invalid Period '${periodKey}'. Expected YYYY-MM.` });
      continue;
    }
    if (!/^-?\d+(\.\d+)?$/.test(amtRaw)) {
      errors.push({ row: i + 1, message: `Invalid Amount '${amtRaw}'.` });
      continue;
    }

    const dedupeKey = `${accountCode.toLowerCase()}|${periodKey}|${department.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      errors.push({ row: i + 1, message: `Duplicate budget line for ${accountCode} / ${periodKey}.` });
      continue;
    }
    seen.add(dedupeKey);

    rows.push({
      rowNumber: i + 1,
      accountCode,
      periodKey,
      amount: toFixedMoney4(toDecimal(amtRaw)),
      department,
      notes,
    });
  }

  return { rows, errors };
}
