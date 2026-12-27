"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Download } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";

interface CashFlowData {
  meta: { companyName: string; currencyCode: string; dateFrom: string; dateTo: string };
  operatingActivities: {
    netProfit: string;
    nonCashAdjustments: string;
    workingCapitalChanges: string;
    netCashFromOperating: string;
  };
  investingActivities: { netCashFromInvesting: string };
  financingActivities: { netCashFromFinancing: string };
  summary: {
    netChangeInCash: string;
    openingCash: string;
    closingCashCalculated: string;
    closingCashGeneralLedger: string;
    reconciliationVariance: string;
    isReconciled: boolean;
  };
}

export default function CashFlowPage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = React.useState(`${today.slice(0, 4)}-01-01`);
  const [dateTo, setDateTo] = React.useState(today);
  const [report, setReport] = React.useState<CashFlowData | null>(null);

  const loadReport = React.useCallback(async (orgId: string, compId: string, from: string, to: string) => {
    if (!orgId || !compId) return;
    const res = await fetch(
      `/api/reports/cash-flow?organizationId=${orgId}&companyId=${compId}&dateFrom=${from}&dateTo=${to}`
    );
    if (res.ok) setReport(await res.json());
  }, []);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadReport(org.id, comp.id, dateFrom, dateTo);
      }
    });
  }, [loadReport, dateFrom, dateTo]);

  function handleExport(format: "csv" | "pdf") {
    if (!organizationId || !companyId) return;
    window.open(
      `/api/reports/export?organizationId=${organizationId}&companyId=${companyId}&type=cash-flow&format=${format}&dateFrom=${dateFrom}&dateTo=${dateTo}`,
      "_blank"
    );
  }

  const ccy = report?.meta.currencyCode ?? "USD";

  return (
    <PageContainer
      title="Cash Flow Statement (Indirect Method)"
      description="Operating, Investing, and Financing cash movements reconciled against posted GL Cash & Bank balances."
      actions={
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-36"><TextInput label="From" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
          <div className="w-36"><TextInput label="To" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
          <Button size="sm" variant="secondary" onClick={() => handleExport("csv")}><Download className="mr-1 h-3.5 w-3.5" /> CSV</Button>
          <Button size="sm" variant="secondary" onClick={() => handleExport("pdf")}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
        </div>
      }
    >
      {report && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {report.summary.isReconciled ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
              ) : (
                <AlertCircle className="h-4 w-4 text-[var(--warning)]" />
              )}
              {report.meta.companyName} — Cash Flow ({report.meta.dateFrom} to {report.meta.dateTo})
            </CardTitle>
            <CardDescription>
              GL Cash Reconciliation: {report.summary.isReconciled ? "Reconciled (0.00 variance)" : `Variance: ${report.summary.reconciliationVariance}`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-1.5 border-b border-[var(--border-subtle)] pb-3">
              <p className="text-xs font-semibold uppercase text-[var(--text-secondary)]">Operating Activities</p>
              <div className="flex justify-between"><span>Net Profit / (Loss)</span><MoneyDisplay amount={Number(report.operatingActivities.netProfit)} currency={ccy} /></div>
              <div className="flex justify-between"><span>Non-Cash Adjustments (Depreciation/Amortization)</span><MoneyDisplay amount={Number(report.operatingActivities.nonCashAdjustments)} currency={ccy} /></div>
              <div className="flex justify-between"><span>Changes in Operating Working Capital</span><MoneyDisplay amount={Number(report.operatingActivities.workingCapitalChanges)} currency={ccy} /></div>
              <div className="flex justify-between font-semibold"><span>Net Cash from Operating Activities</span><MoneyDisplay amount={Number(report.operatingActivities.netCashFromOperating)} currency={ccy} /></div>
            </div>

            <div className="flex justify-between border-b border-[var(--border-subtle)] pb-3 font-semibold">
              <span>Net Cash from Investing Activities</span>
              <MoneyDisplay amount={Number(report.investingActivities.netCashFromInvesting)} currency={ccy} />
            </div>

            <div className="flex justify-between border-b border-[var(--border-subtle)] pb-3 font-semibold">
              <span>Net Cash from Financing Activities</span>
              <MoneyDisplay amount={Number(report.financingActivities.netCashFromFinancing)} currency={ccy} />
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between"><span>Net Increase / (Decrease) in Cash</span><MoneyDisplay amount={Number(report.summary.netChangeInCash)} currency={ccy} /></div>
              <div className="flex justify-between"><span>Opening Cash &amp; Cash Equivalents</span><MoneyDisplay amount={Number(report.summary.openingCash)} currency={ccy} /></div>
              <div className="flex justify-between font-bold text-base border-t-2 border-[var(--border-strong)] pt-2">
                <span>Closing Cash &amp; Cash Equivalents (GL)</span>
                <MoneyDisplay amount={Number(report.summary.closingCashGeneralLedger)} currency={ccy} />
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
