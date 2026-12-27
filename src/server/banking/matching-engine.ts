import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import type { JournalLineInput } from "@/server/accounting/posting-service";

export interface MatchCandidateBookItem {
  journalLineId: string;
  journalEntryId: string;
  journalNumber: string;
  transactionDate: string;
  reference: string | null;
  description: string;
  /** Signed movement on the bank asset account: Debit (+) = deposit/inflow, Credit (-) = withdrawal/outflow */
  signedAmount: string;
  currencyCode: string;
}

export interface ScoredMatchCandidate extends MatchCandidateBookItem {
  score: number;
  reasons: string[];
}

function normalizeTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
}

/**
 * Deterministic rule-based bank statement matching scorer (zero AI).
 * Requires exact currency and exact signed amount equality, plus date within tolerance.
 */
export function scoreMatchCandidates(params: {
  statementDate: string;
  statementSignedAmount: string;
  statementCurrency: string;
  statementReference?: string | null;
  statementDescription: string;
  dateToleranceDays?: number;
  candidates: MatchCandidateBookItem[];
}): ScoredMatchCandidate[] {
  const tolerance = params.dateToleranceDays ?? 5;
  const stmtAmt = toDecimal(params.statementSignedAmount);
  const stmtMs = Date.parse(`${params.statementDate}T00:00:00Z`);
  const stmtRef = (params.statementReference ?? "").trim().toLowerCase();
  const stmtTokens = normalizeTokens(params.statementDescription);

  const scored: ScoredMatchCandidate[] = [];

  for (const c of params.candidates) {
    if (c.currencyCode.toUpperCase() !== params.statementCurrency.toUpperCase()) continue;
    if (!toDecimal(c.signedAmount).toDecimalPlaces(4).equals(stmtAmt.toDecimalPlaces(4))) continue;

    const candMs = Date.parse(`${c.transactionDate}T00:00:00Z`);
    const daysDiff = Math.abs(Math.round((stmtMs - candMs) / (24 * 60 * 60 * 1000)));
    if (daysDiff > tolerance) continue;

    let score = 50; // Exact amount & currency
    const reasons: string[] = ["Exact amount and currency match"];

    if (daysDiff === 0) {
      score += 25;
      reasons.push("Exact date match");
    } else {
      score += Math.max(5, 20 - daysDiff * 3);
      reasons.push(`Date within ${daysDiff} day(s)`);
    }

    const candRef = (c.reference ?? "").trim().toLowerCase();
    if (stmtRef && candRef && (stmtRef === candRef || candRef.includes(stmtRef) || stmtRef.includes(candRef))) {
      score += 20;
      reasons.push("Reference match");
    }

    const candTokens = normalizeTokens(c.description);
    let overlap = 0;
    for (const tok of stmtTokens) {
      if (candTokens.has(tok)) overlap++;
    }
    if (overlap > 0) {
      score += Math.min(10, overlap * 5);
      reasons.push("Description token overlap");
    }

    scored.push({ ...c, score, reasons });
  }

  return scored.sort((a, b) => b.score - a.score);
}

/**
 * Balanced GL journal lines for an inter-account Bank Transfer.
 * Debit: Destination Bank/Cash Account
 * Credit: Source Bank/Cash Account
 */
export function buildBankTransferJournalLines(params: {
  sourceLedgerAccountId: string;
  destinationLedgerAccountId: string;
  amount: string | number;
  reference: string;
  description: string;
}): JournalLineInput[] {
  if (params.sourceLedgerAccountId === params.destinationLedgerAccountId) {
    throw new ValidationError("Source and destination accounts must be different.");
  }
  const amt = toDecimal(params.amount);
  if (amt.lte(0)) {
    throw new ValidationError("Bank transfer amount must be greater than zero.");
  }
  const fixed = toFixedMoney4(amt);
  return [
    {
      accountId: params.destinationLedgerAccountId,
      description: `${params.description} (Transfer In)`,
      debitAmount: fixed,
      creditAmount: "0.0000",
      reference: params.reference,
    },
    {
      accountId: params.sourceLedgerAccountId,
      description: `${params.description} (Transfer Out)`,
      debitAmount: "0.0000",
      creditAmount: fixed,
      reference: params.reference,
    },
  ];
}

/**
 * Balanced GL journal lines for categorizing an unmatched bank statement transaction
 * (e.g., Bank Charge, Interest Received, Direct Debit, Direct Credit).
 */
export function buildBankAdjustmentJournalLines(params: {
  bankLedgerAccountId: string;
  counterpartAccountId: string;
  signedAmount: string | number; // Positive = inflow to bank (Dr Bank / Cr Counterpart); Negative = outflow (Dr Counterpart / Cr Bank)
  description: string;
  reference?: string | null;
}): JournalLineInput[] {
  if (params.bankLedgerAccountId === params.counterpartAccountId) {
    throw new ValidationError("Counterpart account cannot be the same as the bank ledger account.");
  }
  const signed = toDecimal(params.signedAmount);
  if (signed.isZero()) {
    throw new ValidationError("Adjustment amount cannot be zero.");
  }
  const absFixed = toFixedMoney4(signed.abs());
  const ref = params.reference ?? undefined;

  if (signed.gt(0)) {
    // Bank Inflow (e.g., Interest Received): Dr Bank, Cr Counterpart
    return [
      {
        accountId: params.bankLedgerAccountId,
        description: params.description,
        debitAmount: absFixed,
        creditAmount: "0.0000",
        reference: ref,
      },
      {
        accountId: params.counterpartAccountId,
        description: params.description,
        debitAmount: "0.0000",
        creditAmount: absFixed,
        reference: ref,
      },
    ];
  }

  // Bank Outflow (e.g., Bank Charge): Dr Counterpart, Cr Bank
  return [
    {
      accountId: params.counterpartAccountId,
      description: params.description,
      debitAmount: absFixed,
      creditAmount: "0.0000",
      reference: ref,
    },
    {
      accountId: params.bankLedgerAccountId,
      description: params.description,
      debitAmount: "0.0000",
      creditAmount: absFixed,
      reference: ref,
    },
  ];
}

/**
 * Deterministic Bank Reconciliation formula:
 *   Adjusted Bank Balance = Statement Closing Balance + Deposits in Transit - Outstanding Payments
 *   Reconciliation Difference = Adjusted Bank Balance - Book Closing Balance
 * A reconciliation can only be completed when Reconciliation Difference == 0.0000.
 */
export function calculateReconciliationSummary(params: {
  statementClosingBalance: string | number;
  bookClosingBalance: string | number;
  depositsInTransit: string | number; // Positive sum of unmatched book inflows
  outstandingPayments: string | number; // Positive sum of unmatched book outflows
}) {
  const stmtClosing = toDecimal(params.statementClosingBalance);
  const bookClosing = toDecimal(params.bookClosingBalance);
  const dit = toDecimal(params.depositsInTransit);
  const outPay = toDecimal(params.outstandingPayments);

  const adjustedBankBalance = stmtClosing.plus(dit).minus(outPay).toDecimalPlaces(4);
  const difference = adjustedBankBalance.minus(bookClosing).toDecimalPlaces(4);

  return {
    statementClosingBalance: toFixedMoney4(stmtClosing),
    bookClosingBalance: toFixedMoney4(bookClosing),
    depositsInTransit: toFixedMoney4(dit),
    outstandingPayments: toFixedMoney4(outPay),
    adjustedBankBalance: toFixedMoney4(adjustedBankBalance),
    reconciliationDifference: toFixedMoney4(difference),
    isBalanced: difference.isZero(),
  };
}
