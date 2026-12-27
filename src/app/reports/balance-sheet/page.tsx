"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Download } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";

interface BsItem {
  accountId: string;
  code: string;
  name: string;
  balance: string;
}

interface BsData {
  meta: { companyName: string; currencyCode: string; asOfDate: string; fiscalYearStartDate: string };
  assets: {
    currentAssets: BsItem[];
    nonCurrentAssets: BsItem[];
    totalCurrentAssets: string;
    totalNonCurrentAssets: string;
    totalAssets: string;
  };
  liabilities: {
    currentLiabilities: BsItem[];
    nonCurrentLiabilities: BsItem[];
    totalCurrentLiabilities: string;
    totalNonCurrentLiabilities: string;
    totalLiabilities: string;
  };
  equity: {
    equityAccounts: BsItem[];
    priorPeriodsRetainedEarnings: string;
    currentPeriodEarnings: string;
    totalEquity: string;
  };
  equation: {
    totalAssets: string;
    totalLiabilitiesAndEquity: string;
    difference: string;
    isBalanced: boolean;
  };
}

export default function BalanceSheetPage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [asOfDate, setAsOfDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = React.useState<BsData | null>(null);

  const loadReport = React.useCallback(async (orgId: string, compId: string, date: string) => {
    if (!orgId || !compId) return;
    const res = await fetch(
      `/api/reports/balance-sheet?organizationId=${orgId}&companyId=${compId}&asOfDate=${date}`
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
        loadReport(org.id, comp.id, asOfDate);
      }
    });
  }, [loadReport, asOfDate]);

  function handleExport(format: "csv" | "pdf") {
    if (!organizationId || !companyId) return;
    window.open(
      `/api/reports/export?organizationId=${organizationId}&companyId=${companyId}&type=balance-sheet&format=${format}&asOfDate=${asOfDate}`,
      "_blank"
    );
  }

  const ccy = report?.meta.currencyCode ?? "USD";

  const renderGroup = (title: string, rows: BsItem[], totalLabel: string, totalVal: string) => (
    <div className="mb-4">
      <h4 className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">{title}</h4>
      {rows.map((r) => (
        <div key={r.accountId} className="flex justify-between border-b border-[var(--border-subtle)]/50 py-1.5 text-xs">
          <Link href={`/accounting/general-ledger?accountId=${r.accountId}`} className="hover:text-[var(--accent-primary)] hover:underline">
            <span className="font-mono text-[var(--text-secondary)]">{r.code}</span> {r.name}
          </Link>
          <MoneyDisplay amount={Number(r.balance)} currency={ccy} />
        </div>
      ))}
      <div className="mt-1 flex justify-between text-xs font-semibold">
        <span>{totalLabel}</span>
        <MoneyDisplay amount={Number(totalVal)} currency={ccy} />
      </div>
    </div>
  );

  return (
    <PageContainer
      title="Balance Sheet"
      description="Assets, Liabilities, and Equity as of a specific accounting date with live equation verification."
      actions={
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-40"><TextInput label="As of Date" type="date" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} /></div>
          <Button size="sm" variant="secondary" onClick={() => handleExport("csv")}><Download className="mr-1 h-3.5 w-3.5" /> CSV</Button>
          <Button size="sm" variant="secondary" onClick={() => handleExport("pdf")}><Download className="mr-1 h-3.5 w-3.5" /> PDF</Button>
        </div>
      }
    >
      {report && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {report.equation.isBalanced ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-[var(--danger)]" />
                )}
                {report.meta.companyName} — Balance Sheet as of {report.meta.asOfDate}
              </CardTitle>
              <CardDescription>
                Accounting Equation (Assets = Liabilities + Equity):{" "}
                {report.equation.isBalanced ? "Balanced" : `Difference of ${report.equation.difference}`} • FY Start: {report.meta.fiscalYearStartDate}
              </CardDescription>
            </CardHeader>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Assets</CardTitle></CardHeader>
              <CardContent>
                {renderGroup("Current Assets", report.assets.currentAssets, "Total Current Assets", report.assets.totalCurrentAssets)}
                {renderGroup("Non-Current Assets", report.assets.nonCurrentAssets, "Total Non-Current Assets", report.assets.totalNonCurrentAssets)}
                <div className="mt-4 flex justify-between border-t-2 border-[var(--border-strong)] pt-3 text-sm font-bold">
                  <span>Total Assets</span>
                  <MoneyDisplay amount={Number(report.assets.totalAssets)} currency={ccy} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Liabilities &amp; Equity</CardTitle></CardHeader>
              <CardContent>
                {renderGroup("Current Liabilities", report.liabilities.currentLiabilities, "Total Current Liabilities", report.liabilities.totalCurrentLiabilities)}
                {renderGroup("Non-Current Liabilities", report.liabilities.nonCurrentLiabilities, "Total Non-Current Liabilities", report.liabilities.totalNonCurrentLiabilities)}
                <div className="mb-4">
                  <h4 className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">Equity</h4>
                  {report.equity.equityAccounts.map((e) => (
                    <div key={e.accountId} className="flex justify-between border-b border-[var(--border-subtle)]/50 py-1.5 text-xs">
                      <span><span className="font-mono text-[var(--text-secondary)]">{e.code}</span> {e.name}</span>
                      <MoneyDisplay amount={Number(e.balance)} currency={ccy} />
                    </div>
                  ))}
                  <div className="flex justify-between border-b border-[var(--border-subtle)]/50 py-1.5 text-xs">
                    <span>Prior Periods Retained Earnings (Unclosed)</span>
                    <MoneyDisplay amount={Number(report.equity.priorPeriodsRetainedEarnings)} currency={ccy} />
                  </div>
                  <div className="flex justify-between border-b border-[var(--border-subtle)]/50 py-1.5 text-xs">
                    <span>Current Period Earnings</span>
                    <MoneyDisplay amount={Number(report.equity.currentPeriodEarnings)} currency={ccy} />
                  </div>
                  <div className="mt-1 flex justify-between text-xs font-semibold">
                    <span>Total Equity</span>
                    <MoneyDisplay amount={Number(report.equity.totalEquity)} currency={ccy} />
                  </div>
                </div>
                <div className="mt-4 flex justify-between border-t-2 border-[var(--border-strong)] pt-3 text-sm font-bold">
                  <span>Total Liabilities &amp; Equity</span>
                  <MoneyDisplay amount={Number(report.equation.totalLiabilitiesAndEquity)} currency={ccy} />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
