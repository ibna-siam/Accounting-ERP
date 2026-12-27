import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { CustomerRefundStatus, CustomerReturnStatus } from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

export const ALLOWED_RETURN_TRANSITIONS: Record<CustomerReturnStatus, CustomerReturnStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["UNDER_REVIEW", "APPROVED", "REJECTED", "ON_HOLD", "CANCELLED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED", "ON_HOLD", "CANCELLED"],
  ON_HOLD: ["UNDER_REVIEW", "APPROVED", "REJECTED", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  APPROVED: ["AWAITING_RECEIPT", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"],
  AWAITING_RECEIPT: ["PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"],
  PARTIALLY_RECEIVED: ["PARTIALLY_RECEIVED", "RECEIVED", "INSPECTED"],
  RECEIVED: ["INSPECTED"],
  INSPECTED: ["PARTIALLY_PROCESSED", "PROCESSED"],
  PARTIALLY_PROCESSED: ["PROCESSED", "CLOSED"],
  PROCESSED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export function assertValidReturnTransition(
  from: CustomerReturnStatus,
  to: CustomerReturnStatus
) {
  if (!ALLOWED_RETURN_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid customer return transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_REFUND_TRANSITIONS: Record<CustomerRefundStatus, CustomerRefundStatus[]> = {
  PENDING_APPROVAL: ["APPROVED", "REJECTED"],
  APPROVED: ["PROCESSED", "REJECTED"],
  PROCESSED: ["REVERSED"],
  REVERSED: [],
  REJECTED: [],
};

export function assertValidRefundTransition(
  from: CustomerRefundStatus,
  to: CustomerRefundStatus
) {
  if (!ALLOWED_REFUND_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid customer refund transition: ${from} -> ${to}.`);
  }
}

export interface ReturnEligibilityInput {
  originalQuantity: DecimalInput;
  previouslyReturnedQuantity: DecimalInput;
  activePendingQuantity?: DecimalInput;
  requestedQuantity: DecimalInput;
  originalTransactionDate: string;
  returnRequestDate: string;
  returnWindowDays?: number | null;
}

export interface ReturnEligibilityResult {
  eligible: boolean;
  remainingReturnableQuantity: string;
  daysElapsed: number;
  withinReturnWindow: boolean;
  reason?: string;
}

/**
 * Deterministic Return Eligibility Validator (zero AI).
 */
export function evaluateReturnEligibility(input: ReturnEligibilityInput): ReturnEligibilityResult {
  const orig = toDecimal(input.originalQuantity);
  const prev = toDecimal(input.previouslyReturnedQuantity);
  const pending = toDecimal(input.activePendingQuantity ?? 0);
  const req = toDecimal(input.requestedQuantity);

  if (req.lte(0)) {
    throw new ValidationError("Requested return quantity must be greater than zero.");
  }

  const remaining = Decimal.max(0, orig.minus(prev).minus(pending));
  const origMs = Date.parse(`${input.originalTransactionDate}T00:00:00Z`);
  const reqMs = Date.parse(`${input.returnRequestDate}T00:00:00Z`);
  if (Number.isNaN(origMs) || Number.isNaN(reqMs)) {
    throw new ValidationError("Invalid transaction or return request date.");
  }

  const daysElapsed = Math.floor((reqMs - origMs) / 86_400_000);
  if (daysElapsed < 0) {
    return {
      eligible: false,
      remainingReturnableQuantity: toFixedMoney4(remaining),
      daysElapsed,
      withinReturnWindow: false,
      reason: "Return request date cannot be earlier than the original transaction date.",
    };
  }

  const withinWindow =
    input.returnWindowDays === undefined ||
    input.returnWindowDays === null ||
    daysElapsed <= input.returnWindowDays;

  if (!withinWindow) {
    return {
      eligible: false,
      remainingReturnableQuantity: toFixedMoney4(remaining),
      daysElapsed,
      withinReturnWindow: false,
      reason: `Return window of ${input.returnWindowDays} days exceeded (${daysElapsed} days elapsed).`,
    };
  }

  if (req.gt(remaining)) {
    return {
      eligible: false,
      remainingReturnableQuantity: toFixedMoney4(remaining),
      daysElapsed,
      withinReturnWindow: true,
      reason: `Requested return quantity (${toFixedMoney4(req)}) exceeds remaining returnable quantity (${toFixedMoney4(remaining)}).`,
    };
  }

  return {
    eligible: true,
    remainingReturnableQuantity: toFixedMoney4(remaining),
    daysElapsed,
    withinReturnWindow: true,
  };
}

export interface ReturnLineCreditInput {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  taxRatePercent?: DecimalInput;
}

export function computeReturnCreditTotals(params: {
  lines: ReturnLineCreditInput[];
  restockingFeePercent?: DecimalInput;
  handlingFeeAmount?: DecimalInput;
}) {
  if (!params.lines.length) {
    throw new ValidationError("At least one return line is required.");
  }

  let subtotal = toDecimal(0);
  let taxTotal = toDecimal(0);

  const computedLines = params.lines.map((l, idx) => {
    const qty = toDecimal(l.quantity);
    const price = toDecimal(l.unitPrice);
    const taxPct = toDecimal(l.taxRatePercent ?? 0);

    if (qty.lte(0)) throw new ValidationError(`Line ${idx + 1}: quantity must be > 0.`);
    if (price.isNegative()) throw new ValidationError(`Line ${idx + 1}: unit price cannot be negative.`);
    if (taxPct.isNegative() || taxPct.gt(100)) {
      throw new ValidationError(`Line ${idx + 1}: invalid tax rate.`);
    }

    const lineSub = qty.times(price).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const lineTax = lineSub.times(taxPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const lineGross = lineSub.plus(lineTax).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    subtotal = subtotal.plus(lineSub);
    taxTotal = taxTotal.plus(lineTax);

    return {
      quantity: toFixedMoney4(qty),
      unitPrice: toFixedMoney4(price),
      taxRatePercent: taxPct.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      lineCreditSubtotal: toFixedMoney4(lineSub),
      lineTaxAmount: toFixedMoney4(lineTax),
      lineNetCredit: toFixedMoney4(lineGross),
    };
  });

  const restockPct = toDecimal(params.restockingFeePercent ?? 0);
  const handlingFee = toDecimal(params.handlingFeeAmount ?? 0);
  if (restockPct.isNegative() || restockPct.gt(100)) {
    throw new ValidationError("Restocking fee percent must be between 0 and 100.");
  }
  if (handlingFee.isNegative()) {
    throw new ValidationError("Handling fee cannot be negative.");
  }

  const restockingFee = subtotal.times(restockPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const grossCredit = subtotal.plus(taxTotal);
  const totalFees = restockingFee.plus(handlingFee);
  if (totalFees.gt(grossCredit)) {
    throw new ValidationError("Restocking and handling fees cannot exceed the gross return credit.");
  }

  const netCredit = grossCredit.minus(totalFees).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    lines: computedLines,
    subtotalAmount: toFixedMoney4(subtotal),
    taxAdjustmentAmount: toFixedMoney4(taxTotal),
    restockingFeeAmount: toFixedMoney4(restockingFee),
    handlingFeeAmount: toFixedMoney4(handlingFee),
    netCreditAmount: toFixedMoney4(netCredit),
  };
}

export function validateInspectionDispositionQty(params: {
  receivedQuantity: DecimalInput;
  alreadyInspectedQuantity: DecimalInput;
  dispositionQuantity: DecimalInput;
}) {
  const received = toDecimal(params.receivedQuantity);
  const inspected = toDecimal(params.alreadyInspectedQuantity);
  const qty = toDecimal(params.dispositionQuantity);

  if (qty.lte(0)) {
    throw new ValidationError("Inspection disposition quantity must be greater than zero.");
  }
  const uninspected = received.minus(inspected);
  if (qty.gt(uninspected)) {
    throw new ValidationError(
      `Disposition quantity (${toFixedMoney4(qty)}) exceeds remaining uninspected received quantity (${toFixedMoney4(Decimal.max(0, uninspected))}).`
    );
  }
  return toFixedMoney4(inspected.plus(qty));
}
