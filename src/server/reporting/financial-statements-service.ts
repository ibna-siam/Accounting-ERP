import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  accountingSettings,
  accounts,
  invoices,
  journalEntries,
  journalLines,
} from "@/lib/db/schema";
import { toDecimal, toFixedMoney4 } from "@/lib/decimal";
import { ValidationError } from "@/lib/errors";
import { getCashManagementSummary } from "@/server/banking/accounts-service";
import { getAccountsPayableSummary } from "@/server/purchases/ap-service";
import { getAccountsReceivableSummary } from "@/server/sales/ar-service";
import {
  computeBalanceSheet,
  computeCashFlowIndirect,
  computeFinancialRatios,
  computeProfitAndLoss,
  computeTrialBalance,
  type PostedLedgerLine,
  type ReportAccountMeta,
} from "./calculations";

async function loadCompanyAccounts(companyId: string): Promise<ReportAccountMeta[]> {
  return getDb()
    .select({
      id: accounts.id,
      code: accounts.code,
      name: accounts.name,
      category: accounts.category,
      subtype: accounts.subtype,
      normalBalance: accounts.normalBalance,
      cashFlowCategory: accounts.cashFlowCategory,
      status: accounts.status,
    })
    .from(accounts)
    .where(eq(accounts.companyId, companyId))
    .orderBy(asc(accounts.code));
}

async function loadPostedLedgerLines(params: {
  companyId: string;
  dateFrom?: string;
  dateTo?: string;
  strictlyBeforeDate?: string;
}): Promise<PostedLedgerLine[]> {
  const conditions = [
    eq(journalEntries.companyId, params.companyId),
    inArray(journalEntries.status, ["POSTED", "REVERSED"]),
  ];
  if (params.dateFrom) conditions.push(gte(journalEntries.transactionDate, params.dateFrom));
  if (params.dateTo) conditions.push(lte(journalEntries.transactionDate, params.dateTo));
  if (params.strictlyBeforeDate) conditions.push(lt(journalEntries.transactionDate, params.strictlyBeforeDate));

  return getDb()
    .select({
      accountId: journalLines.accountId,
      transactionDate: journalEntries.transactionDate,
      debitAmount: journalLines.debitAmount,
      creditAmount: journalLines.creditAmount,
    })
    .from(journalLines)
    .innerJoin(journalEntries, eq(journalLines.journalEntryId, journalEntries.id))
    .where(and(...conditions));
}

export async function resolveFiscalYearStartDate(companyId: string, asOfDate: string): Promise<string> {
  const [settings] = await getDb()
    .select({ fyMonth: accountingSettings.fiscalYearStartMonth })
    .from(accountingSettings)
    .where(eq(accountingSettings.companyId, companyId));

  const fyStartMonth = settings?.fyMonth ?? 1;
  const [y, m] = asOfDate.split("-").map(Number);
  const startYear = m >= fyStartMonth ? y : y - 1;
  return `${startYear}-${String(fyStartMonth).padStart(2, "0")}-01`;
}

export async function getTrialBalanceReport(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
  dateFrom: string;
  dateTo: string;
  category?: string;
}) {
  if (params.dateTo < params.dateFrom) {
    throw new ValidationError("Reporting end date cannot precede start date.");
  }

  const [allAccounts, openingLines, periodLines] = await Promise.all([
    loadCompanyAccounts(params.companyId),
    loadPostedLedgerLines({ companyId: params.companyId, strictlyBeforeDate: params.dateFrom }),
    loadPostedLedgerLines({ companyId: params.companyId, dateFrom: params.dateFrom, dateTo: params.dateTo }),
  ]);

  const filteredAccounts = params.category
    ? allAccounts.filter((a) => a.category === params.category)
    : allAccounts;

  const result = computeTrialBalance({
    accounts: filteredAccounts,
    openingLines,
    periodLines,
  });

  return {
    meta: {
      reportTitle: "Trial Balance",
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      generatedAt: new Date().toISOString(),
      basis: "POSTED_GENERAL_LEDGER",
    },
    ...result,
  };
}

export async function getProfitAndLossReport(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
  dateFrom: string;
  dateTo: string;
  compareDateFrom?: string;
  compareDateTo?: string;
}) {
  if (params.dateTo < params.dateFrom) {
    throw new ValidationError("Reporting end date cannot precede start date.");
  }

  const [allAccounts, periodLines, comparativeLines] = await Promise.all([
    loadCompanyAccounts(params.companyId),
    loadPostedLedgerLines({ companyId: params.companyId, dateFrom: params.dateFrom, dateTo: params.dateTo }),
    params.compareDateFrom && params.compareDateTo
      ? loadPostedLedgerLines({
          companyId: params.companyId,
          dateFrom: params.compareDateFrom,
          dateTo: params.compareDateTo,
        })
      : Promise.resolve(null),
  ]);

  const result = computeProfitAndLoss({
    accounts: allAccounts,
    periodLines,
    comparativeLines,
  });

  return {
    meta: {
      reportTitle: "Profit and Loss Statement",
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      compareDateFrom: params.compareDateFrom ?? null,
      compareDateTo: params.compareDateTo ?? null,
      generatedAt: new Date().toISOString(),
      basis: "POSTED_GENERAL_LEDGER",
    },
    ...result,
  };
}

export async function getBalanceSheetReport(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
  asOfDate: string;
}) {
  const [allAccounts, allLines, fiscalYearStartDate] = await Promise.all([
    loadCompanyAccounts(params.companyId),
    loadPostedLedgerLines({ companyId: params.companyId, dateTo: params.asOfDate }),
    resolveFiscalYearStartDate(params.companyId, params.asOfDate),
  ]);

  const result = computeBalanceSheet({
    accounts: allAccounts,
    allLinesUpToAsOf: allLines,
    fiscalYearStartDate,
  });

  return {
    meta: {
      reportTitle: "Balance Sheet",
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      asOfDate: params.asOfDate,
      fiscalYearStartDate,
      generatedAt: new Date().toISOString(),
      basis: "POSTED_GENERAL_LEDGER",
    },
    ...result,
  };
}

export async function getCashFlowReport(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
  dateFrom: string;
  dateTo: string;
}) {
  if (params.dateTo < params.dateFrom) {
    throw new ValidationError("Reporting end date cannot precede start date.");
  }

  const [allAccounts, openingLines, periodLines] = await Promise.all([
    loadCompanyAccounts(params.companyId),
    loadPostedLedgerLines({ companyId: params.companyId, strictlyBeforeDate: params.dateFrom }),
    loadPostedLedgerLines({ companyId: params.companyId, dateFrom: params.dateFrom, dateTo: params.dateTo }),
  ]);

  const result = computeCashFlowIndirect({
    accounts: allAccounts,
    openingLines,
    periodLines,
  });

  return {
    meta: {
      reportTitle: "Cash Flow Statement (Indirect Method)",
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      generatedAt: new Date().toISOString(),
      basis: "POSTED_GENERAL_LEDGER",
    },
    ...result,
  };
}

export async function getManagementAnalyticsReport(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
  dateFrom: string;
  dateTo: string;
}) {
  const [pnl, bs, ar, ap, cash, allAccounts, periodLines, issuedInvoices] = await Promise.all([
    getProfitAndLossReport(params),
    getBalanceSheetReport({
      companyId: params.companyId,
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      asOfDate: params.dateTo,
    }),
    getAccountsReceivableSummary({ companyId: params.companyId, asOfDate: params.dateTo }),
    getAccountsPayableSummary({ companyId: params.companyId, asOfDate: params.dateTo }),
    getCashManagementSummary(params.companyId),
    loadCompanyAccounts(params.companyId),
    loadPostedLedgerLines({ companyId: params.companyId, dateFrom: params.dateFrom, dateTo: params.dateTo }),
    getDb()
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, params.companyId),
          inArray(invoices.status, ["ISSUED", "PARTIALLY_PAID", "PAID"]),
          gte(invoices.issueDate, params.dateFrom),
          lte(invoices.issueDate, params.dateTo)
        )
      ),
  ]);

  const accById = new Map(allAccounts.map((a) => [a.id, a]));
  const monthlyMap = new Map<string, { month: string; revenue: ReturnType<typeof toDecimal>; expenses: ReturnType<typeof toDecimal> }>();

  for (const line of periodLines) {
    const acc = accById.get(line.accountId);
    if (!acc || (acc.category !== "INCOME" && acc.category !== "EXPENSE")) continue;
    const month = line.transactionDate.slice(0, 7);
    const cur = monthlyMap.get(month) ?? { month, revenue: toDecimal(0), expenses: toDecimal(0) };
    if (acc.category === "INCOME") {
      cur.revenue = cur.revenue.plus(toDecimal(line.creditAmount).minus(toDecimal(line.debitAmount)));
    } else {
      cur.expenses = cur.expenses.plus(toDecimal(line.debitAmount).minus(toDecimal(line.creditAmount)));
    }
    monthlyMap.set(month, cur);
  }

  const monthlyTrend = Array.from(monthlyMap.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((m) => ({
      month: m.month,
      revenue: toFixedMoney4(m.revenue),
      expenses: toFixedMoney4(m.expenses),
      netProfit: toFixedMoney4(m.revenue.minus(m.expenses)),
    }));

  // Revenue by customer from issued/paid invoices
  const customerRevMap = new Map<string, { customerName: string; invoiceCount: number; total: ReturnType<typeof toDecimal> }>();
  for (const inv of issuedInvoices) {
    const name = String(inv.customerSnapshot?.displayName ?? "Customer");
    const cur = customerRevMap.get(inv.customerId) ?? { customerName: name, invoiceCount: 0, total: toDecimal(0) };
    cur.invoiceCount += 1;
    cur.total = cur.total.plus(toDecimal(inv.subtotal));
    customerRevMap.set(inv.customerId, cur);
  }

  const topCustomers = Array.from(customerRevMap.values())
    .sort((a, b) => b.total.minus(a.total).toNumber())
    .slice(0, 10)
    .map((c) => ({
      customerName: c.customerName,
      invoiceCount: c.invoiceCount,
      revenue: toFixedMoney4(c.total),
    }));

  const ratios = computeFinancialRatios({ pnl, balanceSheet: bs });

  return {
    meta: {
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      generatedAt: new Date().toISOString(),
    },
    kpis: {
      totalRevenue: pnl.totals.totalRevenue,
      totalExpenses: toFixedMoney4(
        toDecimal(pnl.totals.totalCogs)
          .plus(toDecimal(pnl.totals.totalOperatingExpenses))
          .plus(toDecimal(pnl.totals.totalOtherExpenses))
      ),
      netProfit: pnl.totals.netProfit,
      cashAndBankPosition: cash.totalCashAndBankPosition,
      accountsReceivable: ar.totalOutstanding,
      accountsPayable: ap.totalOutstanding,
    },
    monthlyTrend,
    topCustomers,
    expenseBreakdown: [...pnl.costOfGoodsSold, ...pnl.operatingExpenses, ...pnl.otherExpenses].slice(0, 12),
    ratios,
    arReconciliation: ar.reconciliation,
    apReconciliation: ap.reconciliation,
  };
}

export async function getDashboardLiveSummary(params: {
  companyId: string;
  companyName: string;
  currencyCode: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const fyStart = await resolveFiscalYearStartDate(params.companyId, today);

  const [analytics, recentJournals] = await Promise.all([
    getManagementAnalyticsReport({
      companyId: params.companyId,
      companyName: params.companyName,
      currencyCode: params.currencyCode,
      dateFrom: fyStart,
      dateTo: today,
    }),
    getDb()
      .select({
        id: journalEntries.id,
        journalNumber: journalEntries.journalNumber,
        transactionDate: journalEntries.transactionDate,
        referenceNumber: journalEntries.referenceNumber,
        description: journalEntries.description,
        status: journalEntries.status,
      })
      .from(journalEntries)
      .where(and(eq(journalEntries.companyId, params.companyId), inArray(journalEntries.status, ["POSTED", "REVERSED"])))
      .orderBy(desc(journalEntries.transactionDate), desc(journalEntries.journalNumber))
      .limit(10),
  ]);

  return {
    ...analytics,
    fiscalYearStartDate: fyStart,
    asOfDate: today,
    recentJournals,
  };
}
