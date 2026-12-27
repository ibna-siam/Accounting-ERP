import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { SalesOrderStatus, ShipmentStatus } from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

export const ALLOWED_SALES_ORDER_TRANSITIONS: Record<SalesOrderStatus, SalesOrderStatus[]> = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["APPROVED", "REJECTED", "CANCELLED"],
  REJECTED: ["DRAFT", "CANCELLED"],
  APPROVED: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PARTIALLY_FULFILLED", "FULFILLED", "INVOICED", "CANCELLED"],
  PARTIALLY_FULFILLED: ["PARTIALLY_FULFILLED", "FULFILLED", "INVOICED", "CLOSED"],
  FULFILLED: ["INVOICED", "CLOSED"],
  INVOICED: ["CLOSED"],
  CLOSED: [],
  CANCELLED: [],
};

export function assertValidSalesOrderTransition(from: SalesOrderStatus, to: SalesOrderStatus) {
  if (!ALLOWED_SALES_ORDER_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid sales order transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  DRAFT: ["DISPATCHED"],
  DISPATCHED: ["DELIVERED", "FAILED", "RETURNED"],
  DELIVERED: ["RETURNED"],
  FAILED: ["RETURNED"],
  RETURNED: [],
};

export function assertValidShipmentTransition(from: ShipmentStatus, to: ShipmentStatus) {
  if (!ALLOWED_SHIPMENT_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid shipment transition: ${from} -> ${to}.`);
  }
}

export interface SalesOrderLineCalcInput {
  quantityOrdered: DecimalInput;
  unitPrice: DecimalInput;
  discountAmount?: DecimalInput;
  taxRatePercent?: DecimalInput;
}

export function computeSalesOrderTotals(
  lines: SalesOrderLineCalcInput[],
  shippingCharge: DecimalInput = 0
) {
  if (!lines.length) {
    throw new ValidationError("Sales order requires at least one line item.");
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
 * Available Quantity = On-hand Quantity - Active Reserved Quantity
 */
export function computeAvailableQuantity(
  onHandQty: DecimalInput,
  activeReservedQty: DecimalInput
): string {
  const avail = toDecimal(onHandQty).minus(toDecimal(activeReservedQty));
  return toFixedMoney4(avail.gt(0) ? avail : 0);
}

/**
 * Computes exact reservable quantity supporting partial reservations without over-reserving.
 */
export function computeReservableQuantity(params: {
  quantityOrdered: DecimalInput;
  alreadyReserved: DecimalInput;
  alreadyShipped: DecimalInput;
  availableInWarehouse: DecimalInput;
  requestedQty?: DecimalInput;
}): {
  remainingNeeded: string;
  reservableQty: string;
  shortageQty: string;
} {
  const ordered = toDecimal(params.quantityOrdered);
  const alreadyRes = toDecimal(params.alreadyReserved);
  const alreadyShipped = toDecimal(params.alreadyShipped);
  const available = toDecimal(params.availableInWarehouse);

  const remainingNeeded = Decimal.max(0, ordered.minus(alreadyShipped).minus(alreadyRes));
  const target = params.requestedQty !== undefined ? toDecimal(params.requestedQty) : remainingNeeded;

  if (target.isNegative()) {
    throw new ValidationError("Requested reservation quantity cannot be negative.");
  }
  if (target.gt(remainingNeeded)) {
    throw new ValidationError(
      `Cannot reserve ${toFixedMoney4(target)}; only ${toFixedMoney4(remainingNeeded)} remaining unreserved on this line.`
    );
  }

  const reservable = Decimal.min(target, Decimal.max(0, available));
  const shortage = Decimal.max(0, target.minus(reservable));

  return {
    remainingNeeded: toFixedMoney4(remainingNeeded),
    reservableQty: toFixedMoney4(reservable),
    shortageQty: toFixedMoney4(shortage),
  };
}
