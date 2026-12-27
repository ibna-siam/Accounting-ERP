"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface AdvancedData {
  summary: {
    totalAssets: string;
    totalIncome: string;
    totalExpenses: string;
    netIncome: string;
    expenseClaimsCount: number;
  };
  cashFlowForecast: {
    openingCash: string;
    projectedInflows: string;
    projectedOutflows: string;
    projectedClosingCash: string;
  };
  checklists: Array<{ id: string; periodKey: string; itemCode: string; title: string; status: string }>;
  retentionPolicies: Array<{ id: string; documentType: string; retentionYears: number }>;
}

export default function AdvancedReportsPage() {
  const [data, setData] = React.useState<AdvancedData | null>(null);
  const [auditLogs, setAuditLogs] = React.useState<Array<{ id: string; eventType: string; targetType: string; createdAt: string }>>([]);

  useExpenseTenant(async ({ organizationId, companyId }) => {
    const [advRes, audRes] = await Promise.all([
      fetch(`/api/advanced-reports?organizationId=${organizationId}&companyId=${companyId}`),
      fetch(`/api/audit?organizationId=${organizationId}&companyId=${companyId}`),
    ]);
    if (advRes.ok) setData(await advRes.json());
    if (audRes.ok) setAuditLogs((await audRes.json()).logs ?? []);
  });

  return (
    <PageContainer
      title="Advanced Reporting, Compliance & Audit"
      description="Deterministic cash-flow forecasting, compliance checklists, retention policies, and immutable audit trail."
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardDescription>Opening Assets</CardDescription><CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.cashFlowForecast.openingCash ?? 0)} /></CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Expected A/R Inflows</CardDescription><CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.cashFlowForecast.projectedInflows ?? 0)} /></CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>A/P + Payroll Outflows</CardDescription><CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.cashFlowForecast.projectedOutflows ?? 0)} /></CardTitle></CardHeader></Card>
        <Card><CardHeader className="pb-2"><CardDescription>Projected Closing Position</CardDescription><CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.cashFlowForecast.projectedClosingCash ?? 0)} /></CardTitle></CardHeader></Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Recent Immutable Audit Events</CardTitle>
          <CardDescription>Source: existing append-only audit_logs table</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5 text-xs">
          {!auditLogs.length ? (
            <p className="text-[var(--text-secondary)]">No audit events recorded yet.</p>
          ) : (
            auditLogs.slice(0, 25).map((l) => (
              <div key={l.id} className="flex justify-between rounded border border-[var(--border-subtle)] p-2">
                <span><strong>{l.eventType}</strong> ({l.targetType})</span>
                <span className="text-[var(--text-secondary)]">{l.createdAt}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
