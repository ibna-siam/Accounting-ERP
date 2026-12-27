"use client";

import * as React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";

interface ManagementData {
  meta: { companyName: string; currencyCode: string; dateFrom: string; dateTo: string };
  kpis: {
    totalRevenue: string;
    totalExpenses: string;
    netProfit: string;
    cashAndBankPosition: string;
    accountsReceivable: string;
    accountsPayable: string;
  };
  monthlyTrend: Array<{ month: string; revenue: string; expenses: string; netProfit: string }>;
  topCustomers: Array<{ customerName: string; invoiceCount: number; revenue: string }>;
  ratios: Array<{ key: string; label: string; formula: string; value: string | null; unit: string; available: boolean }>;
}

export default function ManagementReportsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = React.useState(`${today.slice(0, 4)}-01-01`);
  const [dateTo, setDateTo] = React.useState(today);
  const [data, setData] = React.useState<ManagementData | null>(null);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        const mRes = await fetch(
          `/api/reports/management?organizationId=${org.id}&companyId=${comp.id}&dateFrom=${dateFrom}&dateTo=${dateTo}`
        );
        if (mRes.ok) setData(await mRes.json());
      }
    });
  }, [dateFrom, dateTo]);

  const ccy = data?.meta.currencyCode ?? "USD";

  return (
    <PageContainer
      title="Management Analytics & Financial Ratios"
      description="Deterministic revenue/expense trends, customer concentration, and formula-documented financial ratios."
      actions={
        <div className="flex items-end gap-2">
          <div className="w-36"><TextInput label="From" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></div>
          <div className="w-36"><TextInput label="To" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></div>
        </div>
      }
    >
      {data && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
            <Card><CardHeader className="pb-1"><CardDescription>Revenue</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.totalRevenue)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Expenses</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.totalExpenses)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Net Profit</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.netProfit)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Cash &amp; Bank</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.cashAndBankPosition)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>A/R Open</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.accountsReceivable)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>A/P Open</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(data.kpis.accountsPayable)} currency={ccy} /></CardContent></Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Monthly Revenue vs. Expenses</CardTitle>
                <CardDescription>Derived from posted General Ledger entries</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                {data.monthlyTrend.length === 0 ? (
                  <p className="py-12 text-center text-xs text-[var(--text-secondary)]">No posted revenue/expense activity in this period.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthlyTrend.map((m) => ({ month: m.month, Revenue: Number(m.revenue), Expenses: Number(m.expenses) }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="month" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="Revenue" fill="var(--brand-primary)" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Expenses" fill="var(--status-warning)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Deterministic Financial Ratios</CardTitle>
                <CardDescription>Displayed only when valid non-zero denominators exist</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {data.ratios.map((r) => (
                  <div key={r.key} className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 pb-2">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">{r.label}</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{r.formula}</p>
                    </div>
                    <span className="font-mono text-sm font-semibold">
                      {r.available && r.value !== null ? `${r.value}${r.unit}` : "N/A"}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
