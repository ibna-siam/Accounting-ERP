import { Decimal, toDecimal, toFixedMoney4 } from "@/lib/decimal";

export interface ReportAccountMeta {
  id: string;
  code: string;
  name: string;
  category: string; // ASSET | LIABILITY | EQUITY | INCOME | EXPENSE
  subtype: string;
  normalBalance: string; // DEBIT | CREDIT
  cashFlowCategory: string | null; // OPERATING | INVESTING | FINANCING | NONE
  status: string;
}

export interface PostedLedgerLine {
  accountId: string;
  transactionDate: string;
  debitAmount: string;
  creditAmount: string;
}

function sumByAccount(lines: PostedLedgerLine[]): Map<string, { debit: Decimal; credit: Decimal }> {
  const map = new Map<string, { debit: Decimal; credit: Decimal }>();
  for (const l of lines) {
    const cur = map.get(l.accountId) ?? { debit: toDecimal(0), credit: toDecimal(0) };
    cur.debit = cur.debit.plus(toDecimal(l.debitAmount));
    cur.credit = cur.credit.plus(toDecimal(l.creditAmount));
    map.set(l.accountId, cur);
  }
  return map;
}

/**
 * Natural signed balance for an account given total debits and credits:
 * - DEBIT-normal (ASSET, EXPENSE): debit - credit
 * - CREDIT-normal (LIABILITY, EQUITY, INCOME): credit - debit
 */
export function naturalBalance(debit: Decimal, credit: Decimal, normalBalance: string): Decimal {
  return normalBalance === "CREDIT" ? credit.minus(debit) : debit.minus(credit);
}

// ============================================================================
// 1. TRIAL BALANCE
// ============================================================================

export interface TrialBalanceRow {
  accountId: string;
  code: string;
  name: string;
  category: string;
  subtype: string;
  openingDebit: string;
  openingCredit: string;
  periodDebit: string;
  periodCredit: string;
  closingDebit: string;
  closingCredit: string;
}

export interface TrialBalanceResult {
  rows: TrialBalanceRow[];
  totals: {
    openingDebit: string;
    openingCredit: string;
    periodDebit: string;
    periodCredit: string;
    closingDebit: string;
    closingCredit: string;
    difference: string;
    isBalanced: boolean;
  };
}

export function computeTrialBalance(params: {
  accounts: ReportAccountMeta[];
  openingLines: PostedLedgerLine[]; // Strictly < dateFrom
  periodLines: PostedLedgerLine[]; // dateFrom <= date <= dateTo
}): TrialBalanceResult {
  const openMap = sumByAccount(params.openingLines);
  const perMap = sumByAccount(params.periodLines);

  let totOpenDr = toDecimal(0);
  let totOpenCr = toDecimal(0);
  let totPerDr = toDecimal(0);
  let totPerCr = toDecimal(0);
  let totCloseDr = toDecimal(0);
  let totCloseCr = toDecimal(0);

  const rows: TrialBalanceRow[] = [];

  for (const acc of params.accounts) {
    const o = openMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) };
    const p = perMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) };

    const openNet = o.debit.minus(o.credit);
    const openDr = openNet.gt(0) ? openNet : toDecimal(0);
    const openCr = openNet.lt(0) ? openNet.abs() : toDecimal(0);

    const closeNet = openNet.plus(p.debit).minus(p.credit);
    const closeDr = closeNet.gt(0) ? closeNet : toDecimal(0);
    const closeCr = closeNet.lt(0) ? closeNet.abs() : toDecimal(0);

    if (openDr.isZero() && openCr.isZero() && p.debit.isZero() && p.credit.isZero() && closeDr.isZero() && closeCr.isZero()) {
      continue;
    }

    totOpenDr = totOpenDr.plus(openDr);
    totOpenCr = totOpenCr.plus(openCr);
    totPerDr = totPerDr.plus(p.debit);
    totPerCr = totPerCr.plus(p.credit);
    totCloseDr = totCloseDr.plus(closeDr);
    totCloseCr = totCloseCr.plus(closeCr);

    rows.push({
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      category: acc.category,
      subtype: acc.subtype,
      openingDebit: toFixedMoney4(openDr),
      openingCredit: toFixedMoney4(openCr),
      periodDebit: toFixedMoney4(p.debit),
      periodCredit: toFixedMoney4(p.credit),
      closingDebit: toFixedMoney4(closeDr),
      closingCredit: toFixedMoney4(closeCr),
    });
  }

  const diff = totCloseDr.minus(totCloseCr).toDecimalPlaces(4);

  return {
    rows,
    totals: {
      openingDebit: toFixedMoney4(totOpenDr),
      openingCredit: toFixedMoney4(totOpenCr),
      periodDebit: toFixedMoney4(totPerDr),
      periodCredit: toFixedMoney4(totPerCr),
      closingDebit: toFixedMoney4(totCloseDr),
      closingCredit: toFixedMoney4(totCloseCr),
      difference: toFixedMoney4(diff),
      isBalanced: diff.isZero(),
    },
  };
}

// ============================================================================
// 2. PROFIT & LOSS STATEMENT
// ============================================================================

export interface PnlLineItem {
  accountId: string;
  code: string;
  name: string;
  subtype: string;
  amount: string;
  comparativeAmount: string | null;
  percentOfRevenue: string | null;
}

export interface ProfitAndLossResult {
  revenue: PnlLineItem[];
  costOfGoodsSold: PnlLineItem[];
  operatingExpenses: PnlLineItem[];
  otherIncome: PnlLineItem[];
  otherExpenses: PnlLineItem[];
  totals: {
    totalRevenue: string;
    totalCogs: string;
    grossProfit: string;
    totalOperatingExpenses: string;
    operatingProfit: string;
    totalOtherIncome: string;
    totalOtherExpenses: string;
    netProfit: string;
    comparativeNetProfit: string | null;
  };
}

function isCogs(subtype: string): boolean {
  const s = subtype.toLowerCase();
  return s.includes("cost of goods") || s.includes("cogs") || s.includes("direct cost");
}

function isOtherIncome(subtype: string): boolean {
  const s = subtype.toLowerCase();
  return s.includes("other income") || s.includes("interest income") || s.includes("non-operating");
}

function isOtherExpense(subtype: string): boolean {
  const s = subtype.toLowerCase();
  return s.includes("other expense") || s.includes("finance") || s.includes("interest expense");
}

export function computeProfitAndLoss(params: {
  accounts: ReportAccountMeta[];
  periodLines: PostedLedgerLine[];
  comparativeLines?: PostedLedgerLine[] | null;
}): ProfitAndLossResult {
  const curMap = sumByAccount(params.periodLines);
  const compMap = params.comparativeLines ? sumByAccount(params.comparativeLines) : null;

  const revenue: PnlLineItem[] = [];
  const costOfGoodsSold: PnlLineItem[] = [];
  const operatingExpenses: PnlLineItem[] = [];
  const otherIncome: PnlLineItem[] = [];
  const otherExpenses: PnlLineItem[] = [];

  let totRev = toDecimal(0);
  let totCogs = toDecimal(0);
  let totOpEx = toDecimal(0);
  let totOthInc = toDecimal(0);
  let totOthExp = toDecimal(0);

  let compNet = toDecimal(0);

  for (const acc of params.accounts) {
    if (acc.category !== "INCOME" && acc.category !== "EXPENSE") continue;
    const c = curMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) };
    const amt = naturalBalance(c.debit, c.credit, acc.normalBalance);

    const cp = compMap ? compMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) } : null;
    const compAmt = cp ? naturalBalance(cp.debit, cp.credit, acc.normalBalance) : null;

    if (amt.isZero() && (!compAmt || compAmt.isZero())) continue;

    if (compAmt) {
      compNet = acc.category === "INCOME" ? compNet.plus(compAmt) : compNet.minus(compAmt);
    }

    const item: PnlLineItem = {
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      subtype: acc.subtype,
      amount: toFixedMoney4(amt),
      comparativeAmount: compAmt ? toFixedMoney4(compAmt) : null,
      percentOfRevenue: null,
    };

    if (acc.category === "INCOME") {
      if (isOtherIncome(acc.subtype)) {
        otherIncome.push(item);
        totOthInc = totOthInc.plus(amt);
      } else {
        revenue.push(item);
        totRev = totRev.plus(amt);
      }
    } else {
      if (isCogs(acc.subtype)) {
        costOfGoodsSold.push(item);
        totCogs = totCogs.plus(amt);
      } else if (isOtherExpense(acc.subtype)) {
        otherExpenses.push(item);
        totOthExp = totOthExp.plus(amt);
      } else {
        operatingExpenses.push(item);
        totOpEx = totOpEx.plus(amt);
      }
    }
  }

  // Populate % of revenue deterministically
  const applyPct = (list: PnlLineItem[]) => {
    for (const item of list) {
      item.percentOfRevenue = totRev.gt(0)
        ? toDecimal(item.amount).div(totRev).mul(100).toFixed(2)
        : null;
    }
  };
  applyPct(revenue);
  applyPct(costOfGoodsSold);
  applyPct(operatingExpenses);
  applyPct(otherIncome);
  applyPct(otherExpenses);

  const grossProfit = totRev.minus(totCogs);
  const operatingProfit = grossProfit.minus(totOpEx);
  const netProfit = operatingProfit.plus(totOthInc).minus(totOthExp);

  return {
    revenue,
    costOfGoodsSold,
    operatingExpenses,
    otherIncome,
    otherExpenses,
    totals: {
      totalRevenue: toFixedMoney4(totRev),
      totalCogs: toFixedMoney4(totCogs),
      grossProfit: toFixedMoney4(grossProfit),
      totalOperatingExpenses: toFixedMoney4(totOpEx),
      operatingProfit: toFixedMoney4(operatingProfit),
      totalOtherIncome: toFixedMoney4(totOthInc),
      totalOtherExpenses: toFixedMoney4(totOthExp),
      netProfit: toFixedMoney4(netProfit),
      comparativeNetProfit: compMap ? toFixedMoney4(compNet) : null,
    },
  };
}

// ============================================================================
// 3. BALANCE SHEET
// ============================================================================

export interface BalanceSheetItem {
  accountId: string;
  code: string;
  name: string;
  subtype: string;
  balance: string;
}

export interface BalanceSheetResult {
  assets: {
    currentAssets: BalanceSheetItem[];
    nonCurrentAssets: BalanceSheetItem[];
    totalCurrentAssets: string;
    totalNonCurrentAssets: string;
    totalAssets: string;
  };
  liabilities: {
    currentLiabilities: BalanceSheetItem[];
    nonCurrentLiabilities: BalanceSheetItem[];
    totalCurrentLiabilities: string;
    totalNonCurrentLiabilities: string;
    totalLiabilities: string;
  };
  equity: {
    equityAccounts: BalanceSheetItem[];
    priorPeriodsRetainedEarnings: string; // Unclosed Income - Expense strictly < fiscalYearStartDate
    currentPeriodEarnings: string; // Income - Expense for fiscalYearStartDate <= date <= asOfDate
    totalEquity: string;
  };
  equation: {
    totalAssets: string;
    totalLiabilitiesAndEquity: string;
    difference: string;
    isBalanced: boolean;
  };
}

function isNonCurrentAsset(subtype: string): boolean {
  const s = subtype.toLowerCase();
  return s.includes("fixed") || s.includes("non-current") || s.includes("accumulated depreciation") || s.includes("intangible");
}

function isNonCurrentLiability(subtype: string): boolean {
  const s = subtype.toLowerCase();
  return s.includes("long-term") || s.includes("non-current");
}

/**
 * Computes formal Balance Sheet as of `asOfDate`.
 * Automatically separates unclosed prior-year earnings (date < fiscalYearStartDate)
 * from current-period earnings (fiscalYearStartDate <= date <= asOfDate) so profit
 * is NEVER double-counted and the accounting equation Assets = Liabilities + Equity holds exactly.
 */
export function computeBalanceSheet(params: {
  accounts: ReportAccountMeta[];
  allLinesUpToAsOf: PostedLedgerLine[];
  fiscalYearStartDate: string;
}): BalanceSheetResult {
  const accById = new Map(params.accounts.map((a) => [a.id, a]));
  const totalMap = sumByAccount(params.allLinesUpToAsOf);

  const currentAssets: BalanceSheetItem[] = [];
  const nonCurrentAssets: BalanceSheetItem[] = [];
  const currentLiabilities: BalanceSheetItem[] = [];
  const nonCurrentLiabilities: BalanceSheetItem[] = [];
  const equityAccounts: BalanceSheetItem[] = [];

  let totCurAssets = toDecimal(0);
  let totNonCurAssets = toDecimal(0);
  let totCurLiab = toDecimal(0);
  let totNonCurLiab = toDecimal(0);
  let totEqAccounts = toDecimal(0);

  for (const acc of params.accounts) {
    if (acc.category === "INCOME" || acc.category === "EXPENSE") continue;
    const sum = totalMap.get(acc.id);
    if (!sum) continue;
    // Use category-canonical sign so contra-accounts (e.g., Accumulated Depreciation under ASSET) reduce their section
    const bal =
      acc.category === "ASSET" ? sum.debit.minus(sum.credit) : sum.credit.minus(sum.debit);
    if (bal.isZero()) continue;

    const item: BalanceSheetItem = {
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      subtype: acc.subtype,
      balance: toFixedMoney4(bal),
    };

    if (acc.category === "ASSET") {
      if (isNonCurrentAsset(acc.subtype)) {
        nonCurrentAssets.push(item);
        totNonCurAssets = totNonCurAssets.plus(bal);
      } else {
        currentAssets.push(item);
        totCurAssets = totCurAssets.plus(bal);
      }
    } else if (acc.category === "LIABILITY") {
      if (isNonCurrentLiability(acc.subtype)) {
        nonCurrentLiabilities.push(item);
        totNonCurLiab = totNonCurLiab.plus(bal);
      } else {
        currentLiabilities.push(item);
        totCurLiab = totCurLiab.plus(bal);
      }
    } else if (acc.category === "EQUITY") {
      equityAccounts.push(item);
      totEqAccounts = totEqAccounts.plus(bal);
    }
  }

  // Split P&L lines into prior periods (< fiscalYearStartDate) vs current fiscal year (>= fiscalYearStartDate)
  let priorRetained = toDecimal(0);
  let currentEarnings = toDecimal(0);

  for (const line of params.allLinesUpToAsOf) {
    const acc = accById.get(line.accountId);
    if (!acc || (acc.category !== "INCOME" && acc.category !== "EXPENSE")) continue;
    const creditMinusDebit = toDecimal(line.creditAmount).minus(toDecimal(line.debitAmount));
    if (line.transactionDate < params.fiscalYearStartDate) {
      priorRetained = priorRetained.plus(creditMinusDebit);
    } else {
      currentEarnings = currentEarnings.plus(creditMinusDebit);
    }
  }

  const totalAssets = totCurAssets.plus(totNonCurAssets);
  const totalLiabilities = totCurLiab.plus(totNonCurLiab);
  const totalEquity = totEqAccounts.plus(priorRetained).plus(currentEarnings);
  const totalLiabAndEq = totalLiabilities.plus(totalEquity);
  const diff = totalAssets.minus(totalLiabAndEq).toDecimalPlaces(4);

  return {
    assets: {
      currentAssets,
      nonCurrentAssets,
      totalCurrentAssets: toFixedMoney4(totCurAssets),
      totalNonCurrentAssets: toFixedMoney4(totNonCurAssets),
      totalAssets: toFixedMoney4(totalAssets),
    },
    liabilities: {
      currentLiabilities,
      nonCurrentLiabilities,
      totalCurrentLiabilities: toFixedMoney4(totCurLiab),
      totalNonCurrentLiabilities: toFixedMoney4(totNonCurLiab),
      totalLiabilities: toFixedMoney4(totalLiabilities),
    },
    equity: {
      equityAccounts,
      priorPeriodsRetainedEarnings: toFixedMoney4(priorRetained),
      currentPeriodEarnings: toFixedMoney4(currentEarnings),
      totalEquity: toFixedMoney4(totalEquity),
    },
    equation: {
      totalAssets: toFixedMoney4(totalAssets),
      totalLiabilitiesAndEquity: toFixedMoney4(totalLiabAndEq),
      difference: toFixedMoney4(diff),
      isBalanced: diff.isZero(),
    },
  };
}

// ============================================================================
// 4. CASH FLOW STATEMENT (INDIRECT METHOD)
// ============================================================================

export function isCashOrBankAccount(acc: ReportAccountMeta): boolean {
  if (acc.category !== "ASSET") return false;
  const s = acc.subtype.toLowerCase();
  const n = acc.name.toLowerCase();
  return s.includes("cash") || s.includes("bank") || n.includes("checking") || n.includes("savings") || n.includes("petty cash");
}

export interface CashFlowResult {
  methodology: "INDIRECT";
  operatingActivities: {
    netProfit: string;
    nonCashAdjustments: string;
    workingCapitalChanges: string;
    netCashFromOperating: string;
  };
  investingActivities: {
    netCashFromInvesting: string;
  };
  financingActivities: {
    netCashFromFinancing: string;
  };
  summary: {
    netChangeInCash: string;
    openingCash: string;
    closingCashCalculated: string;
    closingCashGeneralLedger: string;
    reconciliationVariance: string;
    isReconciled: boolean;
  };
}

/**
 * Indirect Method Cash Flow Statement:
 * - Internal bank transfers automatically cancel out because all Cash & Bank accounts are summed together.
 * - Reconciles Calculated Closing Cash against actual GL Cash & Bank balances transparently.
 */
export function computeCashFlowIndirect(params: {
  accounts: ReportAccountMeta[];
  openingLines: PostedLedgerLine[]; // Strictly < dateFrom
  periodLines: PostedLedgerLine[]; // dateFrom <= date <= dateTo
}): CashFlowResult {
  const openMap = sumByAccount(params.openingLines);
  const perMap = sumByAccount(params.periodLines);

  let netProfit = toDecimal(0);
  let nonCashAdj = toDecimal(0);
  let workingCap = toDecimal(0);
  let investing = toDecimal(0);
  let financing = toDecimal(0);
  let openingCash = toDecimal(0);
  let periodCashChange = toDecimal(0);

  for (const acc of params.accounts) {
    const o = openMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) };
    const p = perMap.get(acc.id) ?? { debit: toDecimal(0), credit: toDecimal(0) };

    if (acc.category === "INCOME") {
      netProfit = netProfit.plus(p.credit.minus(p.debit));
      continue;
    }
    if (acc.category === "EXPENSE") {
      const exp = p.debit.minus(p.credit);
      netProfit = netProfit.minus(exp);
      if (acc.subtype.toLowerCase().includes("depreciation") || acc.subtype.toLowerCase().includes("amortization")) {
        nonCashAdj = nonCashAdj.plus(exp);
      }
      continue;
    }

    if (isCashOrBankAccount(acc)) {
      openingCash = openingCash.plus(o.debit.minus(o.credit));
      periodCashChange = periodCashChange.plus(p.debit.minus(p.credit));
      continue;
    }

    // Balance sheet movement in the period (Cash impact: Credit - Debit)
    const cashImpact = p.credit.minus(p.debit);
    if (cashImpact.isZero()) continue;

    if (acc.category === "ASSET") {
      if (acc.subtype.toLowerCase().includes("accumulated depreciation")) {
        // Already added back via depreciation expense if matched; skip double counting if depreciation expense present
        continue;
      }
      if (acc.cashFlowCategory === "INVESTING" || isNonCurrentAsset(acc.subtype)) {
        investing = investing.plus(cashImpact);
      } else {
        workingCap = workingCap.plus(cashImpact);
      }
    } else if (acc.category === "LIABILITY") {
      if (acc.cashFlowCategory === "FINANCING" || isNonCurrentLiability(acc.subtype)) {
        financing = financing.plus(cashImpact);
      } else {
        workingCap = workingCap.plus(cashImpact);
      }
    } else if (acc.category === "EQUITY") {
      financing = financing.plus(cashImpact);
    }
  }

  const netOperating = netProfit.plus(nonCashAdj).plus(workingCap);
  const netChange = netOperating.plus(investing).plus(financing);
  const closingCalc = openingCash.plus(netChange);
  const closingGl = openingCash.plus(periodCashChange);
  const variance = closingCalc.minus(closingGl).toDecimalPlaces(4);

  return {
    methodology: "INDIRECT",
    operatingActivities: {
      netProfit: toFixedMoney4(netProfit),
      nonCashAdjustments: toFixedMoney4(nonCashAdj),
      workingCapitalChanges: toFixedMoney4(workingCap),
      netCashFromOperating: toFixedMoney4(netOperating),
    },
    investingActivities: {
      netCashFromInvesting: toFixedMoney4(investing),
    },
    financingActivities: {
      netCashFromFinancing: toFixedMoney4(financing),
    },
    summary: {
      netChangeInCash: toFixedMoney4(netChange),
      openingCash: toFixedMoney4(openingCash),
      closingCashCalculated: toFixedMoney4(closingCalc),
      closingCashGeneralLedger: toFixedMoney4(closingGl),
      reconciliationVariance: toFixedMoney4(variance),
      isReconciled: variance.isZero(),
    },
  };
}

// ============================================================================
// 5. DETERMINISTIC FINANCIAL RATIOS
// ============================================================================

export interface FinancialRatioItem {
  key: string;
  label: string;
  formula: string;
  value: string | null;
  unit: "%" | "x";
  available: boolean;
}

export function computeFinancialRatios(params: {
  pnl: ProfitAndLossResult;
  balanceSheet: BalanceSheetResult;
}): FinancialRatioItem[] {
  const rev = toDecimal(params.pnl.totals.totalRevenue);
  const gross = toDecimal(params.pnl.totals.grossProfit);
  const net = toDecimal(params.pnl.totals.netProfit);
  const curAssets = toDecimal(params.balanceSheet.assets.totalCurrentAssets);
  const totAssets = toDecimal(params.balanceSheet.assets.totalAssets);
  const curLiab = toDecimal(params.balanceSheet.liabilities.totalCurrentLiabilities);
  const totLiab = toDecimal(params.balanceSheet.liabilities.totalLiabilities);
  const totEq = toDecimal(params.balanceSheet.equity.totalEquity);

  const inventory = params.balanceSheet.assets.currentAssets
    .filter((a) => a.subtype.toLowerCase().includes("inventory"))
    .reduce((acc, a) => acc.plus(toDecimal(a.balance)), toDecimal(0));
  const quickAssets = curAssets.minus(inventory);

  return [
    {
      key: "gross_profit_margin",
      label: "Gross Profit Margin",
      formula: "(Gross Profit / Total Revenue) × 100",
      value: rev.gt(0) ? gross.div(rev).mul(100).toFixed(2) : null,
      unit: "%",
      available: rev.gt(0),
    },
    {
      key: "net_profit_margin",
      label: "Net Profit Margin",
      formula: "(Net Profit / Total Revenue) × 100",
      value: rev.gt(0) ? net.div(rev).mul(100).toFixed(2) : null,
      unit: "%",
      available: rev.gt(0),
    },
    {
      key: "current_ratio",
      label: "Current Ratio",
      formula: "Total Current Assets / Total Current Liabilities",
      value: curLiab.gt(0) ? curAssets.div(curLiab).toFixed(2) : null,
      unit: "x",
      available: curLiab.gt(0),
    },
    {
      key: "quick_ratio",
      label: "Quick Ratio",
      formula: "(Current Assets - Inventory) / Current Liabilities",
      value: curLiab.gt(0) ? quickAssets.div(curLiab).toFixed(2) : null,
      unit: "x",
      available: curLiab.gt(0),
    },
    {
      key: "debt_to_equity",
      label: "Debt-to-Equity Ratio",
      formula: "Total Liabilities / Total Equity",
      value: totEq.gt(0) ? totLiab.div(totEq).toFixed(2) : null,
      unit: "x",
      available: totEq.gt(0),
    },
    {
      key: "return_on_assets",
      label: "Return on Assets (ROA)",
      formula: "(Net Profit / Total Assets) × 100",
      value: totAssets.gt(0) ? net.div(totAssets).mul(100).toFixed(2) : null,
      unit: "%",
      available: totAssets.gt(0),
    },
  ];
}
