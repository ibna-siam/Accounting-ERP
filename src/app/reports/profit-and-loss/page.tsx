"use client";

import * as React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";

interface PnlRow {
  accountId: string;
  code: string;
  name: string;
  amount: string;
  percentOfRevenue: string | null;
}

interface PnlData {
  meta: { companyName: string; currencyCode: string; dateFrom: string; dateTo: string };
  revenue: PnlRow[];
  costOfGoodsSold: PnlRow[];
  operatingExpenses: PnlRow[];
  otherIncome: PnlRow[];
  otherExpenses: PnlRow[];
  totals: {
    totalRevenue: string;
    totalCogs: string;
    grossProfit: string;
    totalOperatingExpenses: string;
    operatingProfit: string;
    totalOtherIncome: string;
    totalOtherExpenses: string;
    netProfit: string;
  };
}

export default function ProfitAndLossPage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = React.useState(`${today.slice(0, 4)}-01-01`);
  const [dateTo, setDateTo] = React.useState(today);
  const [report, setReport] = React.useState<PnlData | null>(null);

  const loadReport = React.useCallback(async (orgId: string, compId: string, from: string, to: string) => {
    if (!orgId || !compId) return;
    const res = await fetch(
      `/api/reports/profit-and-loss?organizationId=${orgId}&companyId=${compId}&dateFrom=${from}&dateTo=${to}`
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
      `/api/reports/export?organizationId=${organizationId}&companyId=${companyId}&type=profit-and-loss&format=${format}&dateFrom=${dateFrom}&dateTo=${dateTo}`,
      "_blank"
    );
  }

  const ccy = report?.meta.currencyCode ?? "USD";

  const renderSection = (title: string, rows: PnlRow[], totalLabel: string, totalVal: string) => (
    <div className="mb-5">
      <h3 className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">{title}</h3>
      {rows.length === 0 ? (
        <p className="py-1 text-xs text-[var(--text-secondary)]">No posted entries in this section.</p>
      ) : (
        rows.map((r) => (
          <div key={r.accountId} className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 py-1.5 text-xs">
            <Link href={`/accounting/general-ledger?accountId=${r.accountId}`} className="text-[var(--text-primary)] hover:text-[var(--accent-primary)] hover:underline">
              <span className="font-mono text-[var(--text-secondary)]">{r.code}</span> {r.name}
            </Link>
            <div className="flex items-center gap-4">
              {r.percentOfRevenue && <span className="tabular-nums text-[11px] text-[var(--text-secondary)]">{r.percentOfRevenue}%</span>}
              <MoneyDisplay amount={Number(r.amount)} currency={ccy} />
            </div>
          </div>
        ))
      )}
      <div className="mt-1.5 flex items-center justify-between pt-1.5 text-xs font-semibold">
        <span>{totalLabel}</span>
        <MoneyDisplay amount={Number(totalVal)} currency={ccy} />
      </div>
    </div>
  );

  return (
    <PageContainer
      title="Profit & Loss Statement"
      description="Income, Cost of Goods Sold, Operating Expenses, and Net Profit derived from posted GL accounts."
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
            <CardTitle>{report.meta.companyName} — Profit &amp; Loss</CardTitle>
            <CardDescription>{report.meta.dateFrom} to {report.meta.dateTo} • Currency: {ccy}</CardDescription>
          </CardHeader>
          <CardContent>
            {renderSection("Revenue", report.revenue, "Total Revenue", report.totals.totalRevenue)}
            {renderSection("Cost of Goods Sold", report.costOfGoodsSold, "Gross Profit", report.totals.grossProfit)}
            {renderSection("Operating Expenses", report.operatingExpenses, "Operating Profit", report.totals.operatingProfit)}
            {report.otherIncome.length > 0 && renderSection("Other Income", report.otherIncome, "Total Other Income", report.totals.totalOtherIncome)}
            {report.otherExpenses.length > 0 && renderSection("Other / Finance Expenses", report.otherExpenses, "Total Other Expenses", report.totals.totalOtherExpenses)}

            <div className="mt-4 flex items-center justify-between border-t-2 border-[var(--border-strong)] pt-3 text-base font-bold">
              <span>Net Profit / (Loss)</span>
              <MoneyDisplay amount={Number(report.totals.netProfit)} currency={ccy} />
            </div>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
