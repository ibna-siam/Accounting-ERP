import Decimal from "decimal.js";

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value: string | number | Decimal): Decimal {
  if (value instanceof Decimal) return value;
  const trimmed = typeof value === "string" ? value.trim() : value;
  if (trimmed === "" || trimmed === null || trimmed === undefined) {
    return new Decimal(0);
  }
  const d = new Decimal(trimmed);
  if (!d.isFinite()) {
    throw new Error("Invalid non-finite decimal value.");
  }
  return d;
}

export function toFixedMoney4(value: string | number | Decimal): string {
  return toDecimal(value).toFixed(4);
}

export function sumDecimals(values: Array<string | number | Decimal>): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDecimal(v)), new Decimal(0));
}

export function decimalsEqual(a: string | number | Decimal, b: string | number | Decimal): boolean {
  return toDecimal(a).toDecimalPlaces(4).equals(toDecimal(b).toDecimalPlaces(4));
}

export { Decimal };
