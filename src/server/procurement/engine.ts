import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { MatchStatus, PoStatus, RequisitionStatus } from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

export const ALLOWED_REQUISITION_TRANSITIONS: Record<RequisitionStatus, RequisitionStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "REJECTED", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  APPROVED: ["CONVERTED", "CANCELLED"],
  CONVERTED: [],
  CANCELLED: [],
};

export function assertValidRequisitionTransition(from: RequisitionStatus, to: RequisitionStatus) {
  if (!ALLOWED_REQUISITION_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid requisition status transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_PO_TRANSITIONS: Record<PoStatus, PoStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "REJECTED", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  APPROVED: ["ISSUED", "CANCELLED"],
  ISSUED: ["PARTIALLY_RECEIVED", "RECEIVED", "CLOSED", "CANCELLED"],
  PARTIALLY_RECEIVED: ["PARTIALLY_RECEIVED", "RECEIVED", "CLOSED"],
  RECEIVED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export function assertValidPoTransition(from: PoStatus, to: PoStatus) {
  if (!ALLOWED_PO_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid purchase order status transition: ${from} -> ${to}.`);
  }
}

export interface PoLineCalcInput {
  quantityOrdered: DecimalInput;
  unitPrice: DecimalInput;
  discountAmount?: DecimalInput;
  taxRatePercent?: DecimalInput;
}

export function computePoTotals(lines: PoLineCalcInput[], shippingCharge: DecimalInput = 0) {
  if (!lines.length) {
    throw new ValidationError("Purchase order requires at least one line item.");
  }

  let subtotal = toDecimal(0);
  let discountTotal = toDecimal(0);
  let taxTotal = toDecimal(0);

  const computedLines = lines.map((line, idx) => {
    const qty = toDecimal(line.quantityOrdered);
    const price = toDecimal(line.unitPrice);
    const discount = toDecimal(line.discountAmount ?? 0);
    const taxPct = toDecimal(line.taxRatePercent ?? 0);

    if (qty.lte(0)) throw new ValidationError(`Line ${idx + 1}: quantity must be greater than zero.`);
    if (price.isNegative()) throw new ValidationError(`Line ${idx + 1}: unit price cannot be negative.`);
    if (discount.isNegative()) throw new ValidationError(`Line ${idx + 1}: discount cannot be negative.`);
    if (taxPct.isNegative() || taxPct.gt(100)) {
      throw new ValidationError(`Line ${idx + 1}: tax rate must be between 0 and 100.`);
    }

    const gross = qty.times(price).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    if (discount.gt(gross)) {
      throw new ValidationError(`Line ${idx + 1}: discount cannot exceed line gross amount.`);
    }
    const net = gross.minus(discount).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const tax = net.times(taxPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const lineTotal = net.plus(tax).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    subtotal = subtotal.plus(gross);
    discountTotal = discountTotal.plus(discount);
    taxTotal = taxTotal.plus(tax);

    return {
      quantityOrdered: toFixedMoney4(qty),
      unitPrice: toFixedMoney4(price),
      discountAmount: toFixedMoney4(discount),
      taxRatePercent: taxPct.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      taxAmount: toFixedMoney4(tax),
      lineTotal: toFixedMoney4(lineTotal),
    };
  });

  const shipping = toDecimal(shippingCharge);
  if (shipping.isNegative()) throw new ValidationError("Shipping charge cannot be negative.");

  const totalAmount = subtotal
    .minus(discountTotal)
    .plus(taxTotal)
    .plus(shipping)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    lines: computedLines,
    subtotal: toFixedMoney4(subtotal),
    discountTotal: toFixedMoney4(discountTotal),
    taxTotal: toFixedMoney4(taxTotal),
    shippingCharge: toFixedMoney4(shipping),
    totalAmount: toFixedMoney4(totalAmount),
  };
}

/**
 * Open purchase commitment = remaining unbilled portion of an APPROVED / ISSUED / RECEIVED PO.
 * Requisitions, DRAFT, SUBMITTED, REJECTED, CANCELLED, and CLOSED POs carry 0.0000 open commitment
 * so commitments are never double-counted with posted supplier bills.
 */
export function computeOpenCommitment(params: {
  poTotalAmount: DecimalInput;
  billedValue: DecimalInput;
  status: PoStatus;
}): string {
  const activeStatuses: PoStatus[] = ["APPROVED", "ISSUED", "PARTIALLY_RECEIVED", "RECEIVED"];
  if (!activeStatuses.includes(params.status)) {
    return "0.0000";
  }
  const remaining = toDecimal(params.poTotalAmount).minus(toDecimal(params.billedValue));
  return toFixedMoney4(remaining.gt(0) ? remaining : 0);
}

export interface ThreeWayMatchInput {
  orderedQty: DecimalInput;
  receivedQty: DecimalInput;
  billedQty: DecimalInput;
  poAmount: DecimalInput;
  billAmount: DecimalInput;
  qtyTolerancePercent: DecimalInput;
  priceTolerancePercent: DecimalInput;
  amountToleranceValue: DecimalInput;
}

export interface ThreeWayMatchEvaluation {
  status: MatchStatus;
  quantityVariance: string;
  amountVariance: string;
  withinTolerance: boolean;
}

/**
 * Deterministic Three-Way Match Engine (PO <-> Goods Receipt <-> Supplier Bill).
 */
export function evaluateThreeWayMatch(input: ThreeWayMatchInput): ThreeWayMatchEvaluation {
  const ordered = toDecimal(input.orderedQty);
  const received = toDecimal(input.receivedQty);
  const billed = toDecimal(input.billedQty);
  const poAmt = toDecimal(input.poAmount);
  const billAmt = toDecimal(input.billAmount);

  const qtyTolPct = toDecimal(input.qtyTolerancePercent);
  const priceTolPct = toDecimal(input.priceTolerancePercent);
  const amtTolVal = toDecimal(input.amountToleranceValue);

  const qtyVariance = billed.minus(received).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const amtVariance = billAmt.minus(poAmt).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  const allowedQtyDiff = ordered.times(qtyTolPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const allowedPriceDiff = poAmt.times(priceTolPct).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const effectiveAmtTolerance = Decimal.max(allowedPriceDiff, amtTolVal);

  const qtyWithinTol = qtyVariance.abs().lte(allowedQtyDiff);
  const amtWithinTol = amtVariance.abs().lte(effectiveAmtTolerance);

  if (billed.gt(ordered.plus(allowedQtyDiff))) {
    return {
      status: "OVER_BILLED",
      quantityVariance: toFixedMoney4(qtyVariance),
      amountVariance: toFixedMoney4(amtVariance),
      withinTolerance: false,
    };
  }

  if (!qtyWithinTol) {
    return {
      status: billed.lt(received) ? "PARTIALLY_MATCHED" : "QUANTITY_MISMATCH",
      quantityVariance: toFixedMoney4(qtyVariance),
      amountVariance: toFixedMoney4(amtVariance),
      withinTolerance: false,
    };
  }

  if (!amtWithinTol) {
    return {
      status: "PRICE_MISMATCH",
      quantityVariance: toFixedMoney4(qtyVariance),
      amountVariance: toFixedMoney4(amtVariance),
      withinTolerance: false,
    };
  }

  const fullyMatched = billed.equals(ordered) && received.equals(ordered);
  return {
    status: fullyMatched ? "MATCHED" : "PARTIALLY_MATCHED",
    quantityVariance: toFixedMoney4(qtyVariance),
    amountVariance: toFixedMoney4(amtVariance),
    withinTolerance: true,
  };
}

export interface QuotationCompareItem {
  id: string;
  supplierId: string;
  supplierName: string;
  quotationReference: string;
  currencyCode: string;
  totalAmount: string;
  discountTotal: string;
  taxTotal: string;
  deliveryCharge: string;
  estimatedDeliveryDays: number | null;
  paymentTermsDays: number | null;
  validUntil: string | null;
  status: string;
}

export function compareSupplierQuotations(quotations: QuotationCompareItem[]) {
  const sorted = [...quotations].sort((a, b) =>
    toDecimal(a.totalAmount).comparedTo(toDecimal(b.totalAmount))
  );
  const lowestTotal = sorted[0] ? toDecimal(sorted[0].totalAmount) : null;

  return sorted.map((q, index) => {
    const total = toDecimal(q.totalAmount);
    const varianceFromLowest = lowestTotal ? toFixedMoney4(total.minus(lowestTotal)) : "0.0000";
    return {
      rankByPrice: index + 1,
      ...q,
      varianceFromLowest,
      // Explicitly preserve nulls so missing info is never confused with zero
      hasDeliveryEstimate: q.estimatedDeliveryDays !== null,
      hasPaymentTerms: q.paymentTermsDays !== null,
    };
  });
}
