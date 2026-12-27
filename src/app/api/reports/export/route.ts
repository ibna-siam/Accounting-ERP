import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { buildCsvString, renderFinancialReportPdfBytes } from "@/server/reporting/export-service";
import {
  getBalanceSheetReport,
  getCashFlowReport,
  getProfitAndLossReport,
  getTrialBalanceReport,
} from "@/server/reporting/financial-statements-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const reportType = url.searchParams.get("type") ?? "";
    const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const dateFrom = url.searchParams.get("dateFrom") ?? `${today.slice(0, 4)}-01-01`;
    const dateTo = url.searchParams.get("dateTo") ?? today;
    const asOfDate = url.searchParams.get("asOfDate") ?? today;

    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }
    if (!["trial-balance", "profit-and-loss", "balance-sheet", "cash-flow"].includes(reportType)) {
      throw new ValidationError("Invalid report type.");
    }
    if (format !== "csv" && format !== "pdf") {
      throw new ValidationError("Export format must be 'csv' or 'pdf'.");
    }

    const perm = format === "pdf" ? "reports.pdf.export" : "reports.csv.export";
    const ctx = await requirePermission(perm, { organizationId, companyId });
    const companyName = ctx.company.displayName;
    const currencyCode = ctx.company.baseCurrency;

    if (reportType === "trial-balance") {
      const tb = await getTrialBalanceReport({ companyId, companyName, currencyCode, dateFrom, dateTo });
      if (format === "csv") {
        const csv = buildCsvString(
          ["Code", "Account", "Category", "Opening Debit", "Opening Credit", "Period Debit", "Period Credit", "Closing Debit", "Closing Credit"],
          tb.rows.map((r) => [r.code, r.name, r.category, r.openingDebit, r.openingCredit, r.periodDebit, r.periodCredit, r.closingDebit, r.closingCredit])
        );
        return new NextResponse(csv, {
          headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="trial-balance-${dateTo}.csv"` },
        });
      }
      const bytes = await renderFinancialReportPdfBytes({
        companyName,
        reportTitle: tb.meta.reportTitle,
        periodLabel: `${dateFrom} to ${dateTo}`,
        currencyCode,
        generatedAt: tb.meta.generatedAt,
        sections: [
          {
            heading: "Account Closing Balances",
            rows: [
              ...tb.rows.map((r) => ({
                label: `${r.code} — ${r.name}`,
                value: Number(r.closingDebit) > 0 ? `Dr ${Number(r.closingDebit).toFixed(2)}` : `Cr ${Number(r.closingCredit).toFixed(2)}`,
              })),
              { label: "Total Debits / Credits", value: `${Number(tb.totals.closingDebit).toFixed(2)} / ${Number(tb.totals.closingCredit).toFixed(2)}`, bold: true },
            ],
          },
        ],
      });
      return new NextResponse(Buffer.from(bytes), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="trial-balance-${dateTo}.pdf"` },
      });
    }

    if (reportType === "profit-and-loss") {
      const pnl = await getProfitAndLossReport({ companyId, companyName, currencyCode, dateFrom, dateTo });
      if (format === "csv") {
        const csv = buildCsvString(
          ["Section", "Code", "Account", "Amount", "% of Revenue"],
          [
            ...pnl.revenue.map((r) => ["Revenue", r.code, r.name, r.amount, r.percentOfRevenue ?? ""]),
            ...pnl.costOfGoodsSold.map((r) => ["COGS", r.code, r.name, r.amount, r.percentOfRevenue ?? ""]),
            ...pnl.operatingExpenses.map((r) => ["Operating Expenses", r.code, r.name, r.amount, r.percentOfRevenue ?? ""]),
            ["Summary", "", "Net Profit", pnl.totals.netProfit, ""],
          ]
        );
        return new NextResponse(csv, {
          headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="profit-and-loss-${dateTo}.csv"` },
        });
      }
      const bytes = await renderFinancialReportPdfBytes({
        companyName,
        reportTitle: pnl.meta.reportTitle,
        periodLabel: `${dateFrom} to ${dateTo}`,
        currencyCode,
        generatedAt: pnl.meta.generatedAt,
        sections: [
          { heading: "Revenue", rows: [...pnl.revenue.map((r) => ({ label: `${r.code} ${r.name}`, value: Number(r.amount).toFixed(2) })), { label: "Total Revenue", value: Number(pnl.totals.totalRevenue).toFixed(2), bold: true }] },
          { heading: "Operating Expenses", rows: [...pnl.operatingExpenses.map((r) => ({ label: `${r.code} ${r.name}`, value: Number(r.amount).toFixed(2) })), { label: "Net Profit / Loss", value: Number(pnl.totals.netProfit).toFixed(2), bold: true }] },
        ],
      });
      return new NextResponse(Buffer.from(bytes), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="profit-and-loss-${dateTo}.pdf"` },
      });
    }

    if (reportType === "balance-sheet") {
      const bs = await getBalanceSheetReport({ companyId, companyName, currencyCode, asOfDate });
      if (format === "csv") {
        const csv = buildCsvString(
          ["Section", "Code", "Account", "Balance"],
          [
            ...bs.assets.currentAssets.map((a) => ["Current Assets", a.code, a.name, a.balance]),
            ...bs.assets.nonCurrentAssets.map((a) => ["Non-Current Assets", a.code, a.name, a.balance]),
            ...bs.liabilities.currentLiabilities.map((l) => ["Current Liabilities", l.code, l.name, l.balance]),
            ...bs.liabilities.nonCurrentLiabilities.map((l) => ["Non-Current Liabilities", l.code, l.name, l.balance]),
            ...bs.equity.equityAccounts.map((e) => ["Equity", e.code, e.name, e.balance]),
            ["Equity", "", "Prior Periods Retained Earnings", bs.equity.priorPeriodsRetainedEarnings],
            ["Equity", "", "Current Period Earnings", bs.equity.currentPeriodEarnings],
          ]
        );
        return new NextResponse(csv, {
          headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="balance-sheet-${asOfDate}.csv"` },
        });
      }
      const bytes = await renderFinancialReportPdfBytes({
        companyName,
        reportTitle: bs.meta.reportTitle,
        periodLabel: `As of ${asOfDate}`,
        currencyCode,
        generatedAt: bs.meta.generatedAt,
        sections: [
          { heading: "Assets", rows: [{ label: "Total Assets", value: Number(bs.assets.totalAssets).toFixed(2), bold: true }] },
          { heading: "Liabilities & Equity", rows: [{ label: "Total Liabilities", value: Number(bs.liabilities.totalLiabilities).toFixed(2) }, { label: "Total Equity", value: Number(bs.equity.totalEquity).toFixed(2) }, { label: "Total Liabilities + Equity", value: Number(bs.equation.totalLiabilitiesAndEquity).toFixed(2), bold: true }] },
        ],
      });
      return new NextResponse(Buffer.from(bytes), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="balance-sheet-${asOfDate}.pdf"` },
      });
    }

    const cf = await getCashFlowReport({ companyId, companyName, currencyCode, dateFrom, dateTo });
    if (format === "csv") {
      const csv = buildCsvString(
        ["Activity", "Line Item", "Amount"],
        [
          ["Operating", "Net Profit", cf.operatingActivities.netProfit],
          ["Operating", "Non-Cash Adjustments", cf.operatingActivities.nonCashAdjustments],
          ["Operating", "Working Capital Changes", cf.operatingActivities.workingCapitalChanges],
          ["Operating", "Net Cash from Operating", cf.operatingActivities.netCashFromOperating],
          ["Investing", "Net Cash from Investing", cf.investingActivities.netCashFromInvesting],
          ["Financing", "Net Cash from Financing", cf.financingActivities.netCashFromFinancing],
          ["Summary", "Opening Cash", cf.summary.openingCash],
          ["Summary", "Closing Cash (GL)", cf.summary.closingCashGeneralLedger],
        ]
      );
      return new NextResponse(csv, {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="cash-flow-${dateTo}.csv"` },
      });
    }
    const bytes = await renderFinancialReportPdfBytes({
      companyName,
      reportTitle: cf.meta.reportTitle,
      periodLabel: `${dateFrom} to ${dateTo}`,
      currencyCode,
      generatedAt: cf.meta.generatedAt,
      sections: [
        {
          heading: "Cash Flow Summary",
          rows: [
            { label: "Net Cash from Operating Activities", value: Number(cf.operatingActivities.netCashFromOperating).toFixed(2) },
            { label: "Net Cash from Investing Activities", value: Number(cf.investingActivities.netCashFromInvesting).toFixed(2) },
            { label: "Net Cash from Financing Activities", value: Number(cf.financingActivities.netCashFromFinancing).toFixed(2) },
            { label: "Opening Cash & Equivalents", value: Number(cf.summary.openingCash).toFixed(2) },
            { label: "Closing Cash & Equivalents", value: Number(cf.summary.closingCashGeneralLedger).toFixed(2), bold: true },
          ],
        },
      ],
    });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="cash-flow-${dateTo}.pdf"` },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
