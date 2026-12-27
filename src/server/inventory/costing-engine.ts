import Decimal from "decimal.js";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { InventoryCountStatus, InventoryTransferStatus } from "@/lib/db/schema";

export type DecimalInput = string | number | Decimal;

export function toFixedUnitCost8(value: DecimalInput): string {
  return toDecimal(value).toDecimalPlaces(8, Decimal.ROUND_HALF_UP).toFixed(8);
}

export function convertToBaseUnit(quantity: DecimalInput, conversionFactor: DecimalInput): string {
  const qty = toDecimal(quantity);
  const factor = toDecimal(conversionFactor);
  if (qty.lte(0)) {
    throw new ValidationError("Quantity must be greater than zero.");
  }
  if (factor.lte(0)) {
    throw new ValidationError("Unit conversion factor must be greater than zero.");
  }
  return toFixedMoney4(qty.times(factor));
}

export interface WacReceiptInput {
  existingQty: DecimalInput;
  existingValue: DecimalInput;
  receiptQty: DecimalInput;
  receiptUnitCost: DecimalInput;
}

export interface WacReceiptResult {
  receiptTotalCost: string;
  newQty: string;
  newValue: string;
  newAverageUnitCost: string;
}

/**
 * Perpetual Moving Weighted-Average Cost on Receipt:
 * New Avg Cost = (Existing Value + Receipt Value) / (Existing Qty + Receipt Qty)
 */
export function computeWeightedAverageReceipt(input: WacReceiptInput): WacReceiptResult {
  const existingQty = toDecimal(input.existingQty);
  const existingValue = toDecimal(input.existingValue);
  const receiptQty = toDecimal(input.receiptQty);
  const receiptUnitCost = toDecimal(input.receiptUnitCost);

  if (receiptQty.lte(0)) {
    throw new ValidationError("Receipt quantity must be greater than zero.");
  }
  if (receiptUnitCost.isNegative()) {
    throw new ValidationError("Receipt unit cost cannot be negative.");
  }

  const receiptTotal = receiptQty.times(receiptUnitCost).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const newQty = existingQty.plus(receiptQty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const newValue = existingValue.plus(receiptTotal).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  const newAvg = newQty.gt(0)
    ? newValue.div(newQty).toDecimalPlaces(8, Decimal.ROUND_HALF_UP)
    : toDecimal(0);

  return {
    receiptTotalCost: toFixedMoney4(receiptTotal),
    newQty: toFixedMoney4(newQty),
    newValue: toFixedMoney4(newValue),
    newAverageUnitCost: toFixedUnitCost8(newAvg),
  };
}

export interface WacIssueInput {
  existingQty: DecimalInput;
  existingValue: DecimalInput;
  currentAverageUnitCost: DecimalInput;
  issueQty: DecimalInput;
  allowNegativeStock?: boolean;
}

export interface WacIssueResult {
  unitCost: string;
  totalCost: string;
  newQty: string;
  newValue: string;
  newAverageUnitCost: string;
}

/**
 * Perpetual Moving Weighted-Average Cost on Issue.
 * When issuing the entire remaining stock, drains remainingValue exactly so zero rounding dust remains.
 */
export function computeWeightedAverageIssue(input: WacIssueInput): WacIssueResult {
  const existingQty = toDecimal(input.existingQty);
  const existingValue = toDecimal(input.existingValue);
  const currentAvg = toDecimal(input.currentAverageUnitCost);
  const issueQty = toDecimal(input.issueQty);

  if (issueQty.lte(0)) {
    throw new ValidationError("Issue quantity must be greater than zero.");
  }

  const newQty = existingQty.minus(issueQty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (newQty.isNegative() && !input.allowNegativeStock) {
    throw new ValidationError(
      `Insufficient stock: requested ${toFixedMoney4(issueQty)}, available ${toFixedMoney4(existingQty)}.`
    );
  }

  const effectiveAvg =
    existingQty.gt(0) && existingValue.gt(0)
      ? existingValue.div(existingQty).toDecimalPlaces(8, Decimal.ROUND_HALF_UP)
      : currentAvg;

  let issueCost: Decimal;
  let newValue: Decimal;
  let nextAvg: Decimal;

  if (newQty.isZero()) {
    // Exact residual reconciliation: drain entire remaining inventory value
    issueCost = existingValue.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    newValue = toDecimal(0);
    nextAvg = toDecimal(0);
  } else {
    issueCost = issueQty.times(effectiveAvg).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    newValue = existingValue.minus(issueCost).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    nextAvg = newQty.gt(0)
      ? newValue.div(newQty).toDecimalPlaces(8, Decimal.ROUND_HALF_UP)
      : effectiveAvg;
  }

  return {
    unitCost: toFixedUnitCost8(effectiveAvg),
    totalCost: toFixedMoney4(issueCost),
    newQty: toFixedMoney4(newQty),
    newValue: toFixedMoney4(newValue),
    newAverageUnitCost: toFixedUnitCost8(nextAvg),
  };
}

export interface FifoLayerInput {
  id: string;
  receiptDate: string;
  remainingQuantity: DecimalInput;
  unitCost: DecimalInput;
  remainingValue: DecimalInput;
}

export interface FifoLayerConsumption {
  layerId: string;
  consumedQuantity: string;
  unitCost: string;
  consumedValue: string;
  newRemainingQuantity: string;
  newRemainingValue: string;
  exhausted: boolean;
}

export interface FifoIssueResult {
  consumptions: FifoLayerConsumption[];
  totalCost: string;
  blendedUnitCost: string;
}

/**
 * Pure FIFO Cost Layer Consumption.
 * Layers must be supplied in chronological order (receiptDate ASC, createdAt ASC).
 */
export function computeFifoIssue(params: {
  layers: FifoLayerInput[];
  issueQty: DecimalInput;
  allowNegativeStock?: boolean;
}): FifoIssueResult {
  const issueQty = toDecimal(params.issueQty);
  if (issueQty.lte(0)) {
    throw new ValidationError("Issue quantity must be greater than zero.");
  }

  const totalAvailable = params.layers.reduce(
    (sum, l) => sum.plus(toDecimal(l.remainingQuantity)),
    toDecimal(0)
  );

  if (totalAvailable.lt(issueQty)) {
    throw new ValidationError(
      `Insufficient FIFO stock layers: requested ${toFixedMoney4(issueQty)}, available ${toFixedMoney4(totalAvailable)}.`
    );
  }

  let remainingToIssue = issueQty;
  let totalCost = toDecimal(0);
  const consumptions: FifoLayerConsumption[] = [];

  for (const layer of params.layers) {
    if (remainingToIssue.lte(0)) break;
    const layerQty = toDecimal(layer.remainingQuantity);
    if (layerQty.lte(0)) continue;

    const layerVal = toDecimal(layer.remainingValue);
    const layerUnitCost = toDecimal(layer.unitCost);
    const take = Decimal.min(remainingToIssue, layerQty).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const newLayerQty = layerQty.minus(take).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const exhausted = newLayerQty.isZero();

    // When exhausting a layer, consume its exact remainingValue so zero rounding dust remains
    const consumedVal = exhausted
      ? layerVal.toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
      : take.times(layerUnitCost).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    const newLayerVal = exhausted
      ? toDecimal(0)
      : layerVal.minus(consumedVal).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    consumptions.push({
      layerId: layer.id,
      consumedQuantity: toFixedMoney4(take),
      unitCost: toFixedUnitCost8(layerUnitCost),
      consumedValue: toFixedMoney4(consumedVal),
      newRemainingQuantity: toFixedMoney4(newLayerQty),
      newRemainingValue: toFixedMoney4(newLayerVal),
      exhausted,
    });

    totalCost = totalCost.plus(consumedVal);
    remainingToIssue = remainingToIssue.minus(take);
  }

  const blendedUnitCost = issueQty.gt(0)
    ? totalCost.div(issueQty).toDecimalPlaces(8, Decimal.ROUND_HALF_UP)
    : toDecimal(0);

  return {
    consumptions,
    totalCost: toFixedMoney4(totalCost),
    blendedUnitCost: toFixedUnitCost8(blendedUnitCost),
  };
}

export interface InventoryAgingSummary {
  bucket0To30Qty: string;
  bucket0To30Value: string;
  bucket31To60Qty: string;
  bucket31To60Value: string;
  bucket61To90Qty: string;
  bucket61To90Value: string;
  bucket90PlusQty: string;
  bucket90PlusValue: string;
  totalQty: string;
  totalValue: string;
}

export function computeInventoryAgingBuckets(params: {
  layers: Array<{
    receiptDate: string;
    remainingQuantity: DecimalInput;
    remainingValue: DecimalInput;
  }>;
  asOfDate: string;
}): InventoryAgingSummary {
  const asOfMs = Date.parse(`${params.asOfDate}T00:00:00Z`);
  if (Number.isNaN(asOfMs)) {
    throw new ValidationError("Invalid asOfDate format.");
  }

  let q0 = toDecimal(0);
  let v0 = toDecimal(0);
  let q31 = toDecimal(0);
  let v31 = toDecimal(0);
  let q61 = toDecimal(0);
  let v61 = toDecimal(0);
  let q90 = toDecimal(0);
  let v90 = toDecimal(0);

  for (const layer of params.layers) {
    const qty = toDecimal(layer.remainingQuantity);
    const val = toDecimal(layer.remainingValue);
    if (qty.lte(0)) continue;

    const receiptMs = Date.parse(`${layer.receiptDate}T00:00:00Z`);
    const ageDays = Math.max(0, Math.floor((asOfMs - receiptMs) / (1000 * 60 * 60 * 24)));

    if (ageDays <= 30) {
      q0 = q0.plus(qty);
      v0 = v0.plus(val);
    } else if (ageDays <= 60) {
      q31 = q31.plus(qty);
      v31 = v31.plus(val);
    } else if (ageDays <= 90) {
      q61 = q61.plus(qty);
      v61 = v61.plus(val);
    } else {
      q90 = q90.plus(qty);
      v90 = v90.plus(val);
    }
  }

  return {
    bucket0To30Qty: toFixedMoney4(q0),
    bucket0To30Value: toFixedMoney4(v0),
    bucket31To60Qty: toFixedMoney4(q31),
    bucket31To60Value: toFixedMoney4(v31),
    bucket61To90Qty: toFixedMoney4(q61),
    bucket61To90Value: toFixedMoney4(v61),
    bucket90PlusQty: toFixedMoney4(q90),
    bucket90PlusValue: toFixedMoney4(v90),
    totalQty: toFixedMoney4(q0.plus(q31).plus(q61).plus(q90)),
    totalValue: toFixedMoney4(v0.plus(v31).plus(v61).plus(v90)),
  };
}

export const ALLOWED_TRANSFER_TRANSITIONS: Record<
  InventoryTransferStatus,
  InventoryTransferStatus[]
> = {
  DRAFT: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function assertValidTransferTransition(
  from: InventoryTransferStatus,
  to: InventoryTransferStatus
) {
  if (!ALLOWED_TRANSFER_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid warehouse transfer transition: ${from} -> ${to}.`);
  }
}

export const ALLOWED_COUNT_TRANSITIONS: Record<InventoryCountStatus, InventoryCountStatus[]> = {
  DRAFT: ["SUBMITTED"],
  SUBMITTED: ["APPROVED", "REJECTED"],
  REJECTED: ["DRAFT"],
  APPROVED: ["POSTED"],
  POSTED: [],
};

export function assertValidCountTransition(from: InventoryCountStatus, to: InventoryCountStatus) {
  if (!ALLOWED_COUNT_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid stock count transition: ${from} -> ${to}.`);
  }
}
