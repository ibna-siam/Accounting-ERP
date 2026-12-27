"use client";

import * as React from "react";
import Link from "next/link";
import { BarChart3, Plus, ShieldAlert } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface BudgetRow {
  id: string;
  budgetCode: string;
  name: string;
  fiscalYear: number;
  scenario: string;
  versionNumber: number;
  status: string;
  currencyCode: string;
  totalBudgetAmount: string;
}

function mapBudgetBadge(status: string): TransactionStatusType {
  if (status === "PUBLISHED") return "posted";
  if (status === "APPROVED") return "reconciled";
  if (status === "SUBMITTED") return "awaiting_approval";
  if (status === "REJECTED" || status === "ARCHIVED") return "voided";
  return "draft";
}

export default function BudgetsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [budgets, setBudgets] = React.useState<BudgetRow[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [name, setName] = React.useState("");
  const [fiscalYear, setFiscalYear] = React.useState(String(new Date().getUTCFullYear()));
  const [scenario, setScenario] = React.useState<"ORIGINAL" | "REVISED" | "FORECAST" | "OPTIMISTIC" | "CONSERVATIVE">("ORIGINAL");

  const loadBudgets = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const res = await fetch(`/api/budgets?organizationId=${orgId}&companyId=${compId}`);
    setLoading(false);
    if (res.ok) setBudgets((await res.json()).budgets ?? []);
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
        loadBudgets(org.id, comp.id);
      }
    });
  }, [loadBudgets]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const fy = Number(fiscalYear) || new Date().getUTCFullYear();
    const res = await fetch("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        name,
        fiscalYear: fy,
        startDate: `${fy}-01-01`,
        endDate: `${fy}-12-31`,
        scenario,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Draft budget created", variant: "success" });
      setShowCreate(false);
      setName("");
      loadBudgets(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create budget", variant: "error" });
    }
  }

  const columns: ColumnDef<BudgetRow>[] = [
    {
      key: "code",
      header: "Code",
      render: (r) => (
        <Link href={`/budgets/${r.id}`} className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline">
          {r.budgetCode}
        </Link>
      ),
    },
    { key: "name", header: "Budget Name", render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "fy", header: "Fiscal Year", render: (r) => <span className="tabular-nums text-xs">FY {r.fiscalYear}</span> },
    { key: "scenario", header: "Scenario / Ver.", render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.scenario} (v{r.versionNumber})</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={mapBudgetBadge(r.status)} /> },
    { key: "total", header: "Total Budget", align: "right", render: (r) => <MoneyDisplay amount={Number(r.totalBudgetAmount)} currency={r.currencyCode} /> },
  ];

  return (
    <PageContainer
      title="Budgets & Planning"
      description="Create, approve, publish, and version company budgets with real-time GL Budget-versus-Actual tracking."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/budgets/variance"><Button variant="secondary" size="sm"><BarChart3 className="mr-1.5 h-3.5 w-3.5" /> Budget vs Actual</Button></Link>
          <Link href="/budgets/controls"><Button variant="secondary" size="sm"><ShieldAlert className="mr-1.5 h-3.5 w-3.5" /> Spending Controls</Button></Link>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}><Plus className="mr-1.5 h-3.5 w-3.5" /> New Budget</Button>
        </div>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Create Draft Budget</CardTitle>
            <CardDescription>Budgets move through Draft → Submitted → Approved → Published with full version history.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-4">
              <TextInput label="Budget Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="FY 2026 Operating Budget" />
              <TextInput label="Fiscal Year" type="number" required value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} />
              <Select
                label="Scenario"
                value={scenario}
                onChange={(e) => setScenario(e.target.value as "ORIGINAL" | "REVISED" | "FORECAST" | "OPTIMISTIC" | "CONSERVATIVE")}
                options={[
                  { value: "ORIGINAL", label: "Original Budget" },
                  { value: "REVISED", label: "Revised Budget" },
                  { value: "FORECAST", label: "Forecast" },
                  { value: "OPTIMISTIC", label: "Optimistic" },
                  { value: "CONSERVATIVE", label: "Conservative" },
                ]}
              />
              <div className="flex items-end gap-2">
                <Button type="submit" size="sm">Create Draft</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={budgets}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search budget code or name..."
        searchFilter={(r, q) => r.budgetCode.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
