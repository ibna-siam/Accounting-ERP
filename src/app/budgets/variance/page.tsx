"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";

interface BudgetOption {
  id: string;
  budgetCode: string;
  name: string;
}

interface VarianceReport {
  budget: { id: string; budgetCode: string; name: string; currencyCode: string; dateFrom: string; dateTo: string };
  summary: {
    totalBudget: string;
    totalActual: string;
    totalRemaining: string;
    overallUtilizationPercent: string | null;
    overBudgetCount: number;
    approachingCount: number;
  };
  rows: Array<{
    accountId: string;
    accountCode: string;
    accountName: string;
    accountCategory: string;
    budget: string;
    actual: string;
    variance: string;
    variancePercent: string | null;
    remaining: string;
    favorability: string;
    thresholdStatus: string;
  }>;
}

export default function BudgetVariancePage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [budgets, setBudgets] = React.useState<BudgetOption[]>([]);
  const [selectedBudgetId, setSelectedBudgetId] = React.useState("");
  const [report, setReport] = React.useState<VarianceReport | null>(null);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        const bRes = await fetch(`/api/budgets?organizationId=${org.id}&companyId=${comp.id}`);
        if (bRes.ok) {
          const list: BudgetOption[] = (await bRes.json()).budgets ?? [];
          setBudgets(list);
          if (list[0]) setSelectedBudgetId(list[0].id);
        }
      }
    });
  }, []);

  React.useEffect(() => {
    if (!organizationId || !companyId || !selectedBudgetId) return;
    fetch(`/api/budgets/variance?organizationId=${organizationId}&companyId=${companyId}&budgetId=${selectedBudgetId}`).then(
      async (res) => {
        if (res.ok) setReport(await res.json());
      }
    );
  }, [organizationId, companyId, selectedBudgetId]);

  const ccy = report?.budget.currencyCode ?? "USD";

  return (
    <PageContainer
      title="Budget vs. Actual Variance Analysis"
      description="Compares budgeted account targets against live posted General Ledger actuals."
      actions={
        <div className="flex items-end gap-2">
          <Link href="/budgets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>
          <div className="w-60">
            <Select
              label="Select Budget"
              value={selectedBudgetId}
              onChange={(e) => setSelectedBudgetId(e.target.value)}
              options={[{ value: "", label: "Select budget..." }, ...budgets.map((b) => ({ value: b.id, label: `${b.budgetCode} — ${b.name}` }))]}
            />
          </div>
          {report && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                window.open(`/api/budgets/export?organizationId=${organizationId}&companyId=${companyId}&budgetId=${report.budget.id}&mode=variance`, "_blank")
              }
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          )}
        </div>
      }
    >
      {report && (
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-5">
            <Card><CardHeader className="pb-1"><CardDescription>Total Budget</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(report.summary.totalBudget)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Posted Actuals</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(report.summary.totalActual)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Remaining</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(report.summary.totalRemaining)} currency={ccy} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Utilization</CardDescription></CardHeader><CardContent className="font-semibold font-mono">{report.summary.overallUtilizationPercent ? `${report.summary.overallUtilizationPercent}%` : "N/A"}</CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Over Budget Accounts</CardDescription></CardHeader><CardContent className="font-semibold text-[var(--danger)]">{report.summary.overBudgetCount}</CardContent></Card>
          </div>

          {report.rows.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Budget vs. Actual by Account</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.rows.slice(0, 10).map((r) => ({ name: r.accountCode, Budget: Number(r.budget), Actual: Number(r.actual) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="name" fontSize={11} />
                    <YAxis fontSize={11} />
                    <Tooltip />
                    <Bar dataKey="Budget" fill="var(--brand-primary)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Actual" fill="var(--status-warning)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Variance Detail ({report.budget.dateFrom} to {report.budget.dateTo})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-left uppercase text-[var(--text-secondary)]">
                      <th className="py-2">Account</th>
                      <th className="py-2 text-right">Budget</th>
                      <th className="py-2 text-right">Actual</th>
                      <th className="py-2 text-right">Variance</th>
                      <th className="py-2 text-right">Remaining</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((r) => (
                      <tr key={r.accountId} className="border-b border-[var(--border-subtle)]/50">
                        <td className="py-2 font-medium">
                          <Link href={`/accounting/general-ledger?accountId=${r.accountId}`} className="text-[var(--accent-primary)] hover:underline">
                            <span className="font-mono">{r.accountCode}</span> {r.accountName}
                          </Link>
                        </td>
                        <td className="py-2 text-right"><MoneyDisplay amount={Number(r.budget)} currency={ccy} /></td>
                        <td className="py-2 text-right"><MoneyDisplay amount={Number(r.actual)} currency={ccy} /></td>
                        <td className="py-2 text-right font-medium"><MoneyDisplay amount={Number(r.variance)} currency={ccy} /></td>
                        <td className="py-2 text-right"><MoneyDisplay amount={Number(r.remaining)} currency={ccy} /></td>
                        <td className="py-2">
                          <StatusBadge
                            status={
                              r.thresholdStatus === "OVER_BUDGET"
                                ? "overdue"
                                : r.thresholdStatus === "CRITICAL" || r.thresholdStatus === "APPROACHING"
                                  ? "awaiting_approval"
                                  : "reconciled"
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
