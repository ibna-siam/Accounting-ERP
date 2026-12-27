import type {
  DiscountType,
  EstimateStatus,
  InvoiceStatus,
  SupplierBillStatus,
  TaxTreatment,
} from "@/lib/db/schema";
import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { JournalLineInput } from "@/server/accounting/posting-service";

export interface SalesLineCalcInput {
  description: string;
  quantity: string | number;
  unitPrice: string | number;
  discountType?: DiscountType;
  discountValue?: string | number;
  taxRatePercent?: string | number;
  incomeAccountId: string;
  taxAccountId?: string | null;
}

export interface CalculatedLine {
  lineSequence: number;
  description: string;
  quantity: string;
  unitPrice: string;
  discountType: DiscountType;
  discountValue: string;
  taxRatePercent: string;
  incomeAccountId: string;
  taxAccountId: string | null;
  lineSubtotal: string; // Net revenue amount (after line discount, before tax)
  lineTax: string;
  lineTotal: string; // Gross line total
}

export interface DocumentCalculationResult {
  lines: CalculatedLine[];
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
}

export function calculateDocumentTotals(params: {
  lines: SalesLineCalcInput[];
  taxTreatment: TaxTreatment;
  discountType?: DiscountType;
  discountValue?: string | number;
}): DocumentCalculationResult {
  if (!Array.isArray(params.lines) || params.lines.length === 0) {
    throw new ValidationError("At least one line item is required.");
  }

  let rawSubtotal = toDecimal(0);
  let lineDiscountSum = toDecimal(0);

  const preliminary = params.lines.map((line, idx) => {
    const qty = toDecimal(line.quantity);
    const price = toDecimal(line.unitPrice);
    if (qty.lte(0)) {
      throw new ValidationError(`Line ${idx + 1}: quantity must be greater than zero.`);
    }
    if (price.isNegative()) {
      throw new ValidationError(`Line ${idx + 1}: unit price cannot be negative.`);
    }

    const gross = qty.mul(price);
    const dType: DiscountType = line.discountType ?? "NONE";
    const dVal = toDecimal(line.discountValue ?? 0);
    if (dVal.isNegative()) {
      throw new ValidationError(`Line ${idx + 1}: discount cannot be negative.`);
    }

    let lineDisc = toDecimal(0);
    if (dType === "PERCENT") {
      if (dVal.gt(100)) throw new ValidationError(`Line ${idx + 1}: percentage discount cannot exceed 100%.`);
      lineDisc = gross.mul(dVal).div(100);
    } else if (dType === "FIXED") {
      if (dVal.gt(gross)) throw new ValidationError(`Line ${idx + 1}: fixed discount cannot exceed line amount.`);
      lineDisc = dVal;
    }

    const afterLineDisc = gross.minus(lineDisc);
    const taxPct = params.taxTreatment === "EXEMPT" ? toDecimal(0) : toDecimal(line.taxRatePercent ?? 0);
    if (taxPct.isNegative() || taxPct.gt(100)) {
      throw new ValidationError(`Line ${idx + 1}: tax rate must be between 0 and 100%.`);
    }

    rawSubtotal = rawSubtotal.plus(afterLineDisc);
    lineDiscountSum = lineDiscountSum.plus(lineDisc);

    return {
      lineSequence: idx + 1,
      description: line.description.trim(),
      qty,
      price,
      dType,
      dVal,
      afterLineDisc,
      taxPct,
      incomeAccountId: line.incomeAccountId,
      taxAccountId: line.taxAccountId ?? null,
    };
  });

  // Document-level discount
  const docDiscType: DiscountType = params.discountType ?? "NONE";
  const docDiscVal = toDecimal(params.discountValue ?? 0);
  if (docDiscVal.isNegative()) {
    throw new ValidationError("Invoice-level discount cannot be negative.");
  }

  let docDiscount = toDecimal(0);
  if (docDiscType === "PERCENT") {
    if (docDiscVal.gt(100)) throw new ValidationError("Invoice-level percentage discount cannot exceed 100%.");
    docDiscount = rawSubtotal.mul(docDiscVal).div(100);
  } else if (docDiscType === "FIXED") {
    if (docDiscVal.gt(rawSubtotal)) {
      throw new ValidationError("Invoice-level fixed discount cannot exceed subtotal.");
    }
    docDiscount = docDiscVal;
  }

  const ratio = rawSubtotal.gt(0) ? rawSubtotal.minus(docDiscount).div(rawSubtotal) : toDecimal(1);

  let sumNet = toDecimal(0);
  let sumTax = toDecimal(0);
  let sumGross = toDecimal(0);

  const calculatedLines: CalculatedLine[] = preliminary.map((item) => {
    const adjustedAmount = item.afterLineDisc.mul(ratio);
    let net: Decimal;
    let tax: Decimal;
    let gross: Decimal;

    if (params.taxTreatment === "EXEMPT" || item.taxPct.isZero()) {
      net = adjustedAmount.toDecimalPlaces(4);
      tax = toDecimal(0);
      gross = net;
    } else if (params.taxTreatment === "INCLUSIVE") {
      gross = adjustedAmount.toDecimalPlaces(4);
      const divisor = toDecimal(1).plus(item.taxPct.div(100));
      net = gross.div(divisor).toDecimalPlaces(4);
      tax = gross.minus(net).toDecimalPlaces(4);
    } else {
      // EXCLUSIVE
      net = adjustedAmount.toDecimalPlaces(4);
      tax = net.mul(item.taxPct).div(100).toDecimalPlaces(4);
      gross = net.plus(tax).toDecimalPlaces(4);
    }

    sumNet = sumNet.plus(net);
    sumTax = sumTax.plus(tax);
    sumGross = sumGross.plus(gross);

    return {
      lineSequence: item.lineSequence,
      description: item.description,
      quantity: toFixedMoney4(item.qty),
      unitPrice: toFixedMoney4(item.price),
      discountType: item.dType,
      discountValue: toFixedMoney4(item.dVal),
      taxRatePercent: item.taxPct.toFixed(4),
      incomeAccountId: item.incomeAccountId,
      taxAccountId: item.taxAccountId,
      lineSubtotal: toFixedMoney4(net),
      lineTax: toFixedMoney4(tax),
      lineTotal: toFixedMoney4(gross),
    };
  });

  return {
    lines: calculatedLines,
    subtotal: toFixedMoney4(sumNet),
    discountTotal: toFixedMoney4(lineDiscountSum.plus(docDiscount)),
    taxTotal: toFixedMoney4(sumTax),
    total: toFixedMoney4(sumGross),
  };
}

export function calculateDueDate(issueDate: string, paymentTermsDays: number): string {
  const [y, m, d] = issueDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + paymentTermsDays));
  return dt.toISOString().slice(0, 10);
}

export type AgingBucket = "CURRENT" | "DAYS_1_30" | "DAYS_31_60" | "DAYS_61_90" | "DAYS_90_PLUS";

export function classifyAgingBucket(dueDate: string, asOfDate: string): {
  bucket: AgingBucket;
  daysOverdue: number;
} {
  const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
  const asOfMs = Date.parse(`${asOfDate}T00:00:00Z`);
  const days = Math.floor((asOfMs - dueMs) / (24 * 60 * 60 * 1000));

  if (days <= 0) return { bucket: "CURRENT", daysOverdue: 0 };
  if (days <= 30) return { bucket: "DAYS_1_30", daysOverdue: days };
  if (days <= 60) return { bucket: "DAYS_31_60", daysOverdue: days };
  if (days <= 90) return { bucket: "DAYS_61_90", daysOverdue: days };
  return { bucket: "DAYS_90_PLUS", daysOverdue: days };
}

const VALID_ESTIMATE_TRANSITIONS: Record<EstimateStatus, EstimateStatus[]> = {
  DRAFT: ["SENT", "DECLINED", "EXPIRED"],
  SENT: ["ACCEPTED", "DECLINED", "EXPIRED"],
  ACCEPTED: ["CONVERTED"],
  DECLINED: [],
  EXPIRED: [],
  CONVERTED: [],
};

export function assertValidEstimateTransition(from: EstimateStatus, to: EstimateStatus) {
  if (!VALID_ESTIMATE_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid estimate status transition: ${from} -> ${to}`);
  }
}

const VALID_INVOICE_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  DRAFT: ["APPROVED", "ISSUED", "VOID"],
  APPROVED: ["ISSUED", "VOID"],
  ISSUED: ["VOID"], // PARTIALLY_PAID / PAID transitions belong strictly to Phase 8 payment allocations
  PARTIALLY_PAID: [],
  PAID: [],
  VOID: [],
};

export function assertValidInvoiceTransition(from: InvoiceStatus, to: InvoiceStatus) {
  if (!VALID_INVOICE_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid invoice status transition: ${from} -> ${to}`);
  }
}

export function buildInvoiceJournalLines(params: {
  arAccountId: string;
  defaultTaxPayableAccountId?: string | null;
  invoiceNumber: string;
  lines: Array<{
    description: string;
    incomeAccountId: string;
    taxAccountId?: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
}): JournalLineInput[] {
  const journalLines: JournalLineInput[] = [];
  let totalAr = toDecimal(0);
  const taxByAccount = new Map<string, Decimal>();

  for (const line of params.lines) {
    const net = toDecimal(line.lineSubtotal);
    const tax = toDecimal(line.lineTax);
    const gross = toDecimal(line.lineTotal);
    totalAr = totalAr.plus(gross);

    if (net.gt(0)) {
      journalLines.push({
        accountId: line.incomeAccountId,
        description: `${params.invoiceNumber} — ${line.description}`,
        debitAmount: "0.0000",
        creditAmount: toFixedMoney4(net),
        reference: params.invoiceNumber,
      });
    }

    if (tax.gt(0)) {
      const taxAcc = line.taxAccountId ?? params.defaultTaxPayableAccountId;
      if (!taxAcc) {
        throw new ValidationError("Taxable invoice line requires a mapped Tax Payable account.");
      }
      taxByAccount.set(taxAcc, (taxByAccount.get(taxAcc) ?? toDecimal(0)).plus(tax));
    }
  }

  for (const [taxAccId, taxAmt] of taxByAccount.entries()) {
    if (taxAmt.gt(0)) {
      journalLines.push({
        accountId: taxAccId,
        description: `${params.invoiceNumber} — Sales Tax Payable`,
        debitAmount: "0.0000",
        creditAmount: toFixedMoney4(taxAmt),
        reference: params.invoiceNumber,
      });
    }
  }

  if (totalAr.lte(0)) {
    throw new ValidationError("Invoice total must be greater than zero to post to General Ledger.");
  }

  // Debit AR Control Account for full Gross Total
  return [
    {
      accountId: params.arAccountId,
      description: `${params.invoiceNumber} — Accounts Receivable`,
      debitAmount: toFixedMoney4(totalAr),
      creditAmount: "0.0000",
      reference: params.invoiceNumber,
    },
    ...journalLines,
  ];
}

export function buildCreditNoteJournalLines(params: {
  arAccountId: string;
  defaultTaxPayableAccountId?: string | null;
  creditNoteNumber: string;
  lines: Array<{
    description: string;
    incomeAccountId: string;
    taxAccountId?: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
}): JournalLineInput[] {
  // Credit Note is the exact mirror of an Invoice: Debit Revenue + Debit Tax Payable, Credit AR
  const invLines = buildInvoiceJournalLines({
    arAccountId: params.arAccountId,
    defaultTaxPayableAccountId: params.defaultTaxPayableAccountId,
    invoiceNumber: params.creditNoteNumber,
    lines: params.lines,
  });

  return invLines.map((l) => ({
    ...l,
    debitAmount: l.creditAmount,
    creditAmount: l.debitAmount,
  }));
}

const VALID_BILL_TRANSITIONS: Record<SupplierBillStatus, SupplierBillStatus[]> = {
  DRAFT: ["APPROVED", "ISSUED", "VOID"],
  APPROVED: ["ISSUED", "VOID"],
  ISSUED: ["VOID"], // PARTIALLY_PAID / PAID transitions occur strictly via Payment Allocation Service
  PARTIALLY_PAID: [],
  PAID: [],
  VOID: [],
};

export function assertValidBillTransition(from: SupplierBillStatus, to: SupplierBillStatus) {
  if (!VALID_BILL_TRANSITIONS[from]?.includes(to)) {
    throw new ValidationError(`Invalid supplier bill status transition: ${from} -> ${to}`);
  }
}

export function derivePaymentStatusFromBalances(params: {
  total: string | number;
  amountPaid: string | number;
  creditApplied: string | number;
}): "ISSUED" | "PARTIALLY_PAID" | "PAID" {
  const total = toDecimal(params.total);
  const settled = toDecimal(params.amountPaid).plus(toDecimal(params.creditApplied));
  const outstanding = total.minus(settled).toDecimalPlaces(4);

  if (outstanding.lte(0)) return "PAID";
  if (toDecimal(params.amountPaid).gt(0)) return "PARTIALLY_PAID";
  return "ISSUED";
}

export function buildBillJournalLines(params: {
  apAccountId: string;
  defaultInputTaxAccountId?: string | null;
  billNumber: string;
  lines: Array<{
    description: string;
    expenseAccountId: string;
    taxAccountId?: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
}): JournalLineInput[] {
  const journalLines: JournalLineInput[] = [];
  let totalAp = toDecimal(0);
  const taxByAccount = new Map<string, Decimal>();

  for (const line of params.lines) {
    const net = toDecimal(line.lineSubtotal);
    const tax = toDecimal(line.lineTax);
    const gross = toDecimal(line.lineTotal);
    totalAp = totalAp.plus(gross);

    if (net.gt(0)) {
      journalLines.push({
        accountId: line.expenseAccountId,
        description: `${params.billNumber} — ${line.description}`,
        debitAmount: toFixedMoney4(net),
        creditAmount: "0.0000",
        reference: params.billNumber,
      });
    }

    if (tax.gt(0)) {
      const taxAcc = line.taxAccountId ?? params.defaultInputTaxAccountId;
      if (!taxAcc) {
        throw new ValidationError("Taxable bill line requires a mapped Input Tax account.");
      }
      taxByAccount.set(taxAcc, (taxByAccount.get(taxAcc) ?? toDecimal(0)).plus(tax));
    }
  }

  for (const [taxAccId, taxAmt] of taxByAccount.entries()) {
    if (taxAmt.gt(0)) {
      journalLines.push({
        accountId: taxAccId,
        description: `${params.billNumber} — Input Tax`,
        debitAmount: toFixedMoney4(taxAmt),
        creditAmount: "0.0000",
        reference: params.billNumber,
      });
    }
  }

  if (totalAp.lte(0)) {
    throw new ValidationError("Supplier bill total must be greater than zero to post to General Ledger.");
  }

  // Credit AP Control Account for full Gross Total
  return [
    ...journalLines,
    {
      accountId: params.apAccountId,
      description: `${params.billNumber} — Accounts Payable`,
      debitAmount: "0.0000",
      creditAmount: toFixedMoney4(totalAp),
      reference: params.billNumber,
    },
  ];
}

export function buildSupplierCreditNoteJournalLines(params: {
  apAccountId: string;
  defaultInputTaxAccountId?: string | null;
  creditNoteNumber: string;
  lines: Array<{
    description: string;
    expenseAccountId: string;
    taxAccountId?: string | null;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
}): JournalLineInput[] {
  // Supplier Credit Note is the exact mirror of a Supplier Bill: Debit AP, Credit Expense + Credit Input Tax
  const billLines = buildBillJournalLines({
    apAccountId: params.apAccountId,
    defaultInputTaxAccountId: params.defaultInputTaxAccountId,
    billNumber: params.creditNoteNumber,
    lines: params.lines,
  });

  return billLines.map((l) => ({
    ...l,
    debitAmount: l.creditAmount,
    creditAmount: l.debitAmount,
  }));
}

export function buildCustomerReceiptJournalLines(params: {
  cashBankAccountId: string;
  arAccountId: string;
  paymentNumber: string;
  amount: string | number;
}): JournalLineInput[] {
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) {
    throw new ValidationError("Receipt amount must be greater than zero.");
  }
  const fixed = toFixedMoney4(amt);
  return [
    {
      accountId: params.cashBankAccountId,
      description: `${params.paymentNumber} — Customer Receipt`,
      debitAmount: fixed,
      creditAmount: "0.0000",
      reference: params.paymentNumber,
    },
    {
      accountId: params.arAccountId,
      description: `${params.paymentNumber} — Accounts Receivable Settlement`,
      debitAmount: "0.0000",
      creditAmount: fixed,
      reference: params.paymentNumber,
    },
  ];
}

export function buildSupplierPaymentJournalLines(params: {
  cashBankAccountId: string;
  apAccountId: string;
  paymentNumber: string;
  amount: string | number;
}): JournalLineInput[] {
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) {
    throw new ValidationError("Payment amount must be greater than zero.");
  }
  const fixed = toFixedMoney4(amt);
  return [
    {
      accountId: params.apAccountId,
      description: `${params.paymentNumber} — Accounts Payable Settlement`,
      debitAmount: fixed,
      creditAmount: "0.0000",
      reference: params.paymentNumber,
    },
    {
      accountId: params.cashBankAccountId,
      description: `${params.paymentNumber} — Supplier Payment`,
      debitAmount: "0.0000",
      creditAmount: fixed,
      reference: params.paymentNumber,
    },
  ];
}
