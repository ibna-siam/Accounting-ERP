"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface ProjectOverview {
  profitability: Array<{
    projectId: string;
    code: string;
    name: string;
    status: string;
    unbilledBillableHours: string;
    revenue: string;
    totalActualCost: string;
    grossProfit: string;
    marginPercent: string;
    costToComplete: string;
    budgetVariance: string;
  }>;
}

export default function ProjectsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [data, setData] = React.useState<ProjectOverview | null>(null);
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [billingMethod, setBillingMethod] = React.useState("TIME_AND_MATERIAL");
  const [budgetAmount, setBudgetAmount] = React.useState("25000");
  const [estimatedCost, setEstimatedCost] = React.useState("18000");

  const load = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(`/api/projects?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`);
    if (res.ok) setData(await res.json());
  }, [tenant]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_project",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        code,
        name,
        billingMethod,
        startDate: new Date().toISOString().slice(0, 10),
        budgetAmount,
        estimatedCost,
      }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Project error", description: d.message ?? "Error", variant: "error" });
    pushToast({ title: "Project created", description: d.project.code, variant: "success" });
    setCode("");
    setName("");
    load();
  }

  return (
    <PageContainer
      title="Project Accounting, Time Tracking & Job Costing"
      description="Track project revenue, labor, materials, overhead, unbilled billable hours, cost-to-complete, and profitability."
    >
      <Card>
        <CardHeader><CardTitle className="text-base">Create Project</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createProject} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <TextInput label="Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="PRJ-001" required />
            <TextInput label="Project Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="ERP Rollout" required />
            <Select
              label="Billing Method"
              value={billingMethod}
              onChange={(e) => setBillingMethod(e.target.value)}
              options={[
                { value: "TIME_AND_MATERIAL", label: "Time & Material" },
                { value: "FIXED_PRICE", label: "Fixed Price" },
                { value: "MILESTONE", label: "Milestone" },
                { value: "INTERNAL", label: "Internal Cost Center" },
              ]}
            />
            <TextInput label="Budget" type="number" step="0.01" value={budgetAmount} onChange={(e) => setBudgetAmount(e.target.value)} />
            <TextInput label="Est. Cost" type="number" step="0.01" value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} />
            <div className="sm:col-span-2 lg:col-span-5 flex justify-end">
              <Button type="submit"><Plus className="mr-1.5 h-4 w-4" /> Create Project</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Project Profitability &amp; Job Costing</CardTitle>
          <CardDescription>Computed deterministically from linked timesheets and cost/revenue entries</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!data?.profitability.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No projects created yet.</p>
          ) : (
            data.profitability.map((p) => (
              <div key={p.projectId} className="rounded-lg border border-[var(--border-subtle)] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><span className="font-mono font-semibold">{p.code}</span> — {p.name}</div>
                  <StatusBadge status={p.status === "ACTIVE" ? "posted" : "draft"} />
                </div>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3 lg:grid-cols-5">
                  <div>Rev: <MoneyDisplay amount={Number(p.revenue)} /></div>
                  <div>Cost: <MoneyDisplay amount={Number(p.totalActualCost)} /></div>
                  <div>Profit: <MoneyDisplay amount={Number(p.grossProfit)} /> ({p.marginPercent}%)</div>
                  <div>Cost-to-Complete: <MoneyDisplay amount={Number(p.costToComplete)} /></div>
                  <div>Unbilled Hrs: {p.unbilledBillableHours}</div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
