export interface RegionalPreset {
  locale: string;
  label: string;
  currencyCode: string;
  currencySymbol: string;
  timezone: string;
  dateFormat: "MM/DD/YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD";
  decimalPlaces: number;
}

export const REGIONAL_PRESETS: Record<string, RegionalPreset> = {
  "en-US": {
    locale: "en-US",
    label: "United States (USD)",
    currencyCode: "USD",
    currencySymbol: "$",
    timezone: "America/New_York",
    dateFormat: "MM/DD/YYYY",
    decimalPlaces: 2,
  },
  "en-GB": {
    locale: "en-GB",
    label: "United Kingdom (GBP)",
    currencyCode: "GBP",
    currencySymbol: "£",
    timezone: "Europe/London",
    dateFormat: "DD/MM/YYYY",
    decimalPlaces: 2,
  },
  "bn-BD": {
    locale: "en-BD",
    label: "Bangladesh (BDT · Asia/Dhaka)",
    currencyCode: "BDT",
    currencySymbol: "৳",
    timezone: "Asia/Dhaka",
    dateFormat: "DD/MM/YYYY",
    decimalPlaces: 2,
  },
};

export function formatRegionalDate(
  isoDate: string,
  dateFormat: RegionalPreset["dateFormat"] = "YYYY-MM-DD"
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return isoDate;
  const [, y, mo, d] = m;
  if (dateFormat === "DD/MM/YYYY") return `${d}/${mo}/${y}`;
  if (dateFormat === "MM/DD/YYYY") return `${mo}/${d}/${y}`;
  return `${y}-${mo}-${d}`;
}

export function formatRegionalMoney(
  amount: string | number,
  options?: {
    locale?: string;
    currencyCode?: string;
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
  }
): string {
  const num = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(num)) return String(amount);
  return new Intl.NumberFormat(options?.locale ?? "en-US", {
    style: "currency",
    currency: options?.currencyCode ?? "USD",
    minimumFractionDigits: options?.minimumFractionDigits ?? 2,
    maximumFractionDigits: options?.maximumFractionDigits ?? 2,
  }).format(num);
}
