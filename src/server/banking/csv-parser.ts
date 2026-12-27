import { createHash } from "crypto";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";

export interface CsvColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  amountColumn?: string;
  debitColumn?: string;
  creditColumn?: string;
  referenceColumn?: string;
  externalIdColumn?: string;
  counterpartyColumn?: string;
  dateFormat?: "AUTO" | "YYYY-MM-DD" | "MM/DD/YYYY" | "DD/MM/YYYY";
}

export interface ParsedStatementRow {
  rowNumber: number;
  transactionDate: string;
  description: string;
  reference: string | null;
  counterparty: string | null;
  externalTransactionId: string | null;
  debitAmount: string; // Outflow (bank withdrawal/charge)
  creditAmount: string; // Inflow (bank deposit/interest)
  signedAmount: string; // Positive for inflow, negative for outflow
  transactionType: string;
  duplicateFingerprint: string;
}

export interface CsvParseResult {
  headers: string[];
  rows: ParsedStatementRow[];
  errors: Array<{ row: number; message: string }>;
}

/**
 * Masks sensitive bank account or routing numbers so full numbers are never exposed in APIs or logs.
 */
export function maskAccountNumber(raw: string | null | undefined): {
  masked: string | null;
  last4: string | null;
} {
  if (!raw?.trim()) return { masked: null, last4: null };
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, "");
  if (cleaned.length <= 4) {
    return { masked: `****${cleaned}`, last4: cleaned };
  }
  const last4 = cleaned.slice(-4);
  return { masked: `${"*".repeat(Math.min(8, cleaned.length - 4))}${last4}`, last4 };
}

/**
 * Pure RFC-4180 CSV tokenizer handling quoted values, embedded commas, and escaped double quotes.
 */
export function parseRawCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  const normalized = csvText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

export function parseStatementDate(
  raw: string,
  format: CsvColumnMapping["dateFormat"] = "AUTO"
): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s;
  }

  const slash = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const y = Number(slash[3]);
    let month: number;
    let day: number;
    if (format === "DD/MM/YYYY" || (format === "AUTO" && a > 12)) {
      day = a;
      month = b;
    } else {
      month = a;
      day = b;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  throw new ValidationError(`Invalid date value '${raw}'. Expected YYYY-MM-DD, MM/DD/YYYY, or DD/MM/YYYY.`);
}

export function parseMoneyCell(raw: string): string {
  const cleaned = raw.replace(/[$,\s]/g, "").trim();
  if (!cleaned) return "0.0000";
  // Support accounting parentheses e.g. (125.50) -> -125.50
  const paren = cleaned.match(/^\((.+)\)$/);
  const valueStr = paren ? `-${paren[1]}` : cleaned;
  if (!/^-?\d+(\.\d+)?$/.test(valueStr)) {
    throw new ValidationError(`Invalid numeric amount '${raw}'.`);
  }
  return toFixedMoney4(toDecimal(valueStr));
}

export function computeDuplicateFingerprint(params: {
  bankAccountId: string;
  transactionDate: string;
  signedAmount: string;
  description: string;
  reference?: string | null;
  externalTransactionId?: string | null;
}): string {
  const payload = [
    params.bankAccountId,
    params.transactionDate,
    params.signedAmount,
    params.description.trim().toLowerCase().replace(/\s+/g, " "),
    (params.reference ?? "").trim().toLowerCase(),
    (params.externalTransactionId ?? "").trim(),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

export function parseBankStatementCsv(params: {
  csvText: string;
  bankAccountId: string;
  mapping: CsvColumnMapping;
}): CsvParseResult {
  const rawRows = parseRawCsvLines(params.csvText);
  if (rawRows.length < 2) {
    throw new ValidationError("CSV file must contain a header row and at least one transaction row.");
  }

  const headers = rawRows[0];
  const idx = (col?: string) => (col ? headers.findIndex((h) => h.toLowerCase() === col.toLowerCase()) : -1);

  const dateIdx = idx(params.mapping.dateColumn);
  const descIdx = idx(params.mapping.descriptionColumn);
  const amountIdx = idx(params.mapping.amountColumn);
  const debitIdx = idx(params.mapping.debitColumn);
  const creditIdx = idx(params.mapping.creditColumn);
  const refIdx = idx(params.mapping.referenceColumn);
  const extIdx = idx(params.mapping.externalIdColumn);
  const cpIdx = idx(params.mapping.counterpartyColumn);

  if (dateIdx < 0) throw new ValidationError(`Mapped date column '${params.mapping.dateColumn}' not found in CSV.`);
  if (descIdx < 0) {
    throw new ValidationError(`Mapped description column '${params.mapping.descriptionColumn}' not found in CSV.`);
  }
  if (amountIdx < 0 && (debitIdx < 0 || creditIdx < 0)) {
    throw new ValidationError("CSV mapping must specify either an amountColumn or both debitColumn and creditColumn.");
  }

  const rows: ParsedStatementRow[] = [];
  const errors: Array<{ row: number; message: string }> = [];

  for (let r = 1; r < rawRows.length; r++) {
    const cells = rawRows[r];
    try {
      const transactionDate = parseStatementDate(cells[dateIdx] ?? "", params.mapping.dateFormat ?? "AUTO");
      const description = (cells[descIdx] ?? "").trim();
      if (!description) throw new ValidationError("Description is required.");

      let debit = toDecimal(0);
      let credit = toDecimal(0);
      let signed = toDecimal(0);

      if (amountIdx >= 0) {
        signed = toDecimal(parseMoneyCell(cells[amountIdx] ?? ""));
        if (signed.isZero()) throw new ValidationError("Transaction amount cannot be zero.");
        if (signed.gt(0)) {
          credit = signed;
        } else {
          debit = signed.abs();
        }
      } else {
        debit = toDecimal(parseMoneyCell(cells[debitIdx] ?? ""));
        credit = toDecimal(parseMoneyCell(cells[creditIdx] ?? ""));
        if (debit.isNegative() || credit.isNegative()) {
          throw new ValidationError("Separate debit/credit columns cannot contain negative values.");
        }
        if (debit.gt(0) && credit.gt(0)) {
          throw new ValidationError("A single statement row cannot have both debit and credit amounts.");
        }
        if (debit.isZero() && credit.isZero()) {
          throw new ValidationError("Statement row must have a non-zero debit or credit amount.");
        }
        signed = credit.gt(0) ? credit : debit.neg();
      }

      const reference = refIdx >= 0 && cells[refIdx] ? cells[refIdx].trim() : null;
      const externalTransactionId = extIdx >= 0 && cells[extIdx] ? cells[extIdx].trim() : null;
      const counterparty = cpIdx >= 0 && cells[cpIdx] ? cells[cpIdx].trim() : null;
      const signedFixed = toFixedMoney4(signed);

      rows.push({
        rowNumber: r + 1,
        transactionDate,
        description,
        reference,
        counterparty,
        externalTransactionId,
        debitAmount: toFixedMoney4(debit),
        creditAmount: toFixedMoney4(credit),
        signedAmount: signedFixed,
        transactionType: signed.gt(0) ? "DEPOSIT" : "WITHDRAWAL",
        duplicateFingerprint: computeDuplicateFingerprint({
          bankAccountId: params.bankAccountId,
          transactionDate,
          signedAmount: signedFixed,
          description,
          reference,
          externalTransactionId,
        }),
      });
    } catch (err) {
      errors.push({
        row: r + 1,
        message: err instanceof Error ? err.message : "Invalid CSV row",
      });
    }
  }

  return { headers, rows, errors };
}
