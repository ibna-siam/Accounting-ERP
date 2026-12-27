"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Download } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";

interface TrialBalanceData {
  meta: { companyName: string; currencyCode: string; dateFrom: string; dateTo: string; generatedAt: string };
  rows: Array<{
    accountId: string;
    code: string;
    name: string;
    category: string;
    openingDebit: string;
    openingCredit: string;
    periodDebit: string;
    periodCredit: string;
    closingDebit: string;
    closingCredit: string;
  }>;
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

export default function TrialBalancePage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = React.useState(`${today.slice(0, 4)}-01-01`);
  const [dateTo, setDateTo] = React.useState(today);
  const [report, setReport] = React.useState<TrialBalanceData | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadReport = React.useCallback(async (orgId: string, compId: string, from: string, to: string) => {
    if (!orgId || !compId) return;
    setLoading(true);
    const res = await fetch(
      `/api/reports/trial-balance?organizationId=${orgId}&companyId=${compId}&dateFrom=${from}&dateTo=${to}`
    );
    setLoading(false);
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
      `/api/reports/export?organizationId=${organizationId}&companyId=${companyId}&type=trial-balance&format=${format}&dateFrom=${dateFrom}&dateTo=${dateTo}`,
      "_blank"
    );
  }

  const ccy = report?.meta.currencyCode ?? "USD";

  return (
    <PageContainer
      title="Trial Balance"
      description="Posted General Ledger account balances with opening, period movement, and closing debit/credit totals."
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
              {report.totals.isBalanced ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
              ) : (
                <AlertCircle className="h-4 w-4 text-[var(--danger)]" />
              )}
              {report.meta.companyName} — Trial Balance ({report.meta.dateFrom} to {report.meta.dateTo})
            </CardTitle>
            <CardDescription>
              Status: {report.totals.isBalanced ? "Balanced (Total Debits = Total Credits)" : `Out of Balance by ${report.totals.difference}`} • Currency: {ccy}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">Loading Trial Balance...</p>
            ) : report.rows.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">No posted General Ledger activity in this reporting period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-left uppercase text-[var(--text-secondary)]">
                      <th className="py-2">Account</th>
                      <th className="py-2">Category</th>
                      <th className="py-2 text-right">Period Dr</th>
                      <th className="py-2 text-right">Period Cr</th>
                      <th className="py-2 text-right">Closing Dr</th>
                      <th className="py-2 text-right">Closing Cr</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.accountId} className="border-b border-[var(--border-subtle)]/50">
                        <td className="py-2 font-medium">
                          <Link href={`/accounting/general-ledger?accountId=${r.accountId}`} className="text-[var(--accent-primary)] hover:underline">
                            <span className="font-mono">{r.code}</span> — {r.name}
                          </Link>
                        </td>
                        <td className="py-2 text-[var(--text-secondary)]">{r.category}</td>
                        <td className="py-2 text-right"><MoneyDisplay amount={Number(r.periodDebit)} currency={ccy} /></td>
                        <td className="py-2 text-right"><MoneyDisplay amount={Number(r.periodCredit)} currency={ccy} /></td>
                        <td className="py-2 text-right font-medium"><MoneyDisplay amount={Number(r.closingDebit)} currency={ccy} /></td>
                        <td className="py-2 text-right font-medium"><MoneyDisplay amount={Number(r.closingCredit)} currency={ccy} /></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[var(--border-strong)] font-semibold">
                      <td className="py-2.5" colSpan={2}>Totals</td>
                      <td className="py-2.5 text-right"><MoneyDisplay amount={Number(report.totals.periodDebit)} currency={ccy} /></td>
                      <td className="py-2.5 text-right"><MoneyDisplay amount={Number(report.totals.periodCredit)} currency={ccy} /></td>
                      <td className="py-2.5 text-right"><MoneyDisplay amount={Number(report.totals.closingDebit)} currency={ccy} /></td>
                      <td className="py-2.5 text-right"><MoneyDisplay amount={Number(report.totals.closingCredit)} currency={ccy} /></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
