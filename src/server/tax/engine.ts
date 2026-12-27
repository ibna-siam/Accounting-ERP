import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type {
  TaxCodeCategory,
  TaxPeriodStatus,
  TaxReturnStatus,
  TaxTreatment,
} from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

export function isTaxEffectiveOnDate(params: {
  effectiveFrom: string;
  effectiveTo?: string | null;
  transactionDate: string;
}): boolean {
  if (params.transactionDate < params.effectiveFrom) return false;
  if (params.effectiveTo && params.transactionDate > params.effectiveTo) return false;
  return true;
}

export interface CentralizedTaxLineInput {
  amountAfterDiscount: DecimalInput;
  ratePercent: DecimalInput;
  treatment: TaxTreatment;
  category: TaxCodeCategory;
  direction: "OUTPUT" | "INPUT";
  recoverablePercent?: DecimalInput; // 0-100 for INPUT tax
  isReversal?: boolean; // true for Credit Notes / Supplier Credit Notes
}

export interface CentralizedTaxLineResult {
  taxableAmount: string;
  taxAmount: string;
  grossAmount: string;
  recoverableTaxAmount: string;
  nonRecoverableTaxAmount: string;
}

/**
 * Deterministic Centralized Tax Line Calculator (exact decimal.js, ROUND_HALF_UP).
 * Supports EXCLUSIVE, INCLUSIVE, EXEMPT treatments, ZERO_RATED / EXEMPT / OUT_OF_SCOPE categories,
 * recoverable vs non-recoverable input tax splits, and credit-note sign reversals.
 */
export function calculateCentralizedTaxLine(
  input: CentralizedTaxLineInput
): CentralizedTaxLineResult {
  const amt = toDecimal(input.amountAfterDiscount);
  const rate = toDecimal(input.ratePercent);
  const recovPct = toDecimal(input.recoverablePercent ?? 100);

  if (amt.isNegative()) {
    throw new ValidationError("Taxable base amount cannot be negative.");
  }
  if (rate.isNegative() || rate.gt(100)) {
    throw new ValidationError("Tax rate percent must be between 0 and 100.");
  }
  if (recovPct.isNegative() || recovPct.gt(100)) {
    throw new ValidationError("Recoverable tax percent must be between 0 and 100.");
  }

  const effectiveZeroTax =
    input.treatment === "EXEMPT" ||
    input.category === "ZERO_RATED" ||
    input.category === "EXEMPT" ||
    input.category === "OUT_OF_SCOPE" ||
    rate.isZero();

  let taxable: Decimal;
  let tax: Decimal;
  let gross: Decimal;

  if (effectiveZeroTax) {
    taxable = amt.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    tax = toDecimal(0);
    gross = taxable;
  } else if (input.treatment === "INCLUSIVE") {
    gross = amt.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const divisor = toDecimal(1).plus(rate.div(100));
    taxable = gross.div(divisor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    tax = gross.minus(taxable).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  } else {
    // EXCLUSIVE
    taxable = amt.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    tax = taxable.times(rate).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    gross = taxable.plus(tax).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }

  let recoverable = toDecimal(0);
  let nonRecoverable = toDecimal(0);

  if (input.direction === "INPUT" && tax.gt(0)) {
    recoverable = tax.times(recovPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    nonRecoverable = tax.minus(recoverable).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  }

  const sign = input.isReversal ? -1 : 1;

  return {
    taxableAmount: toFixedMoney4(taxable.times(sign)),
    taxAmount: toFixedMoney4(tax.times(sign)),
    grossAmount: toFixedMoney4(gross.times(sign)),
    recoverableTaxAmount: toFixedMoney4(recoverable.times(sign)),
    nonRecoverableTaxAmount: toFixedMoney4(nonRecoverable.times(sign)),
  };
}

export function calculateWithholdingTax(params: {
  grossAmount: DecimalInput;
  ratePercent: DecimalInput;
}): {
  grossAmount: string;
  withheldAmount: string;
  netSettlementAmount: string;
} {
  const gross = toDecimal(params.grossAmount);
  const rate = toDecimal(params.ratePercent);
  if (gross.lte(0)) throw new ValidationError("Withholding gross amount must be greater than zero.");
  if (rate.lte(0) || rate.gt(100)) {
    throw new ValidationError("Withholding tax rate must be > 0 and <= 100.");
  }

  const withheld = gross.times(rate).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const net = gross.minus(withheld).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    grossAmount: toFixedMoney4(gross),
    withheldAmount: toFixedMoney4(withheld),
    netSettlementAmount: toFixedMoney4(net),
  };
}

export interface TaxRegisterRowForReturn {
  direction: string; // OUTPUT | INPUT
  taxCategory: string; // STANDARD | ZERO_RATED | EXEMPT | OUT_OF_SCOPE
  taxableAmount: DecimalInput;
  taxAmount: DecimalInput;
  recoverableTaxAmount: DecimalInput;
  nonRecoverableTaxAmount: DecimalInput;
}

export interface TaxAdjustmentForReturn {
  direction: string; // INCREASE_LIABILITY | DECREASE_LIABILITY
  taxAmount: DecimalInput;
}

export function aggregateVatGstReturnBoxes(
  rows: TaxRegisterRowForReturn[],
  adjustments: TaxAdjustmentForReturn[] = []
) {
  let standardRatedSales = toDecimal(0);
  let zeroRatedSales = toDecimal(0);
  let exemptSales = toDecimal(0);
  let outOfScopeSales = toDecimal(0);
  let outputTaxAmount = toDecimal(0);

  let standardRatedPurchases = toDecimal(0);
  let recoverableInputTax = toDecimal(0);
  let nonRecoverableInputTax = toDecimal(0);

  for (const r of rows) {
    const taxable = toDecimal(r.taxableAmount);
    const tax = toDecimal(r.taxAmount);

    if (r.direction === "OUTPUT") {
      outputTaxAmount = outputTaxAmount.plus(tax);
      if (r.taxCategory === "ZERO_RATED") zeroRatedSales = zeroRatedSales.plus(taxable);
      else if (r.taxCategory === "EXEMPT") exemptSales = exemptSales.plus(taxable);
      else if (r.taxCategory === "OUT_OF_SCOPE") outOfScopeSales = outOfScopeSales.plus(taxable);
      else standardRatedSales = standardRatedSales.plus(taxable);
    } else if (r.direction === "INPUT") {
      standardRatedPurchases = standardRatedPurchases.plus(taxable);
      recoverableInputTax = recoverableInputTax.plus(toDecimal(r.recoverableTaxAmount));
      nonRecoverableInputTax = nonRecoverableInputTax.plus(toDecimal(r.nonRecoverableTaxAmount));
    }
  }

  let adjustmentsAmount = toDecimal(0);
  for (const adj of adjustments) {
    const amt = toDecimal(adj.taxAmount);
    adjustmentsAmount =
      adj.direction === "INCREASE_LIABILITY"
        ? adjustmentsAmount.plus(amt)
        : adjustmentsAmount.minus(amt);
  }

  // Net Position = Output Tax - Recoverable Input Tax + Net Adjustments
  const netPosition = outputTaxAmount.minus(recoverableInputTax).plus(adjustmentsAmount);
  const netTaxPayable = netPosition.gt(0) ? netPosition : toDecimal(0);
  const netTaxRecoverable = netPosition.lt(0) ? netPosition.abs() : toDecimal(0);

  return {
    standardRatedSales: toFixedMoney4(standardRatedSales),
    zeroRatedSales: toFixedMoney4(zeroRatedSales),
    exemptSales: toFixedMoney4(exemptSales),
    outOfScopeSales: toFixedMoney4(outOfScopeSales),
    outputTaxAmount: toFixedMoney4(outputTaxAmount),
    standardRatedPurchases: toFixedMoney4(standardRatedPurchases),
    recoverableInputTax: toFixedMoney4(recoverableInputTax),
    nonRecoverableInputTax: toFixedMoney4(nonRecoverableInputTax),
    adjustmentsAmount: toFixedMoney4(adjustmentsAmount),
    netTaxPayable: toFixedMoney4(netTaxPayable),
    netTaxRecoverable: toFixedMoney4(netTaxRecoverable),
  };
}

export const ALLOWED_TAX_PERIOD_TRANSITIONS: Record<TaxPeriodStatus, TaxPeriodStatus[]> = {
  OPEN: ["IN_PREPARATION", "FINALIZED"],
  IN_PREPARATION: ["FINALIZED"],
  FINALIZED: ["REOPENED"],
  REOPENED: ["IN_PREPARATION", "FINALIZED"],
};

export function assertValidTaxPeriodTransition(from: TaxPeriodStatus, to: TaxPeriodStatus) {
  if (!ALLOWED_TAX_PERIOD_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid tax period transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_TAX_RETURN_TRANSITIONS: Record<TaxReturnStatus, TaxReturnStatus[]> = {
  DRAFT: ["UNDER_REVIEW", "APPROVED"],
  UNDER_REVIEW: ["APPROVED", "DRAFT"],
  APPROVED: ["FINALIZED", "UNDER_REVIEW"],
  FINALIZED: [],
};

export function assertValidTaxReturnTransition(from: TaxReturnStatus, to: TaxReturnStatus) {
  if (!ALLOWED_TAX_RETURN_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid tax return transition: ${from} -> ${to}.`);
  }
}
