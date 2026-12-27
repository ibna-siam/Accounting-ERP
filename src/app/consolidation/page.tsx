"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface ConsolidationData {
  groups: Array<{ id: string; code: string; name: string; reportingCurrency: string }>;
  intercompany: Array<{ id: string; referenceNumber: string; amount: string; status: string; description: string }>;
}

interface StatementsData {
  memberCount: number;
  consolidated: {
    assets: string;
    liabilities: string;
    equity: string;
    income: string;
    expenses: string;
    netIncome: string;
    translationReserve: string;
  };
}

export default function ConsolidationPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [data, setData] = React.useState<ConsolidationData | null>(null);
  const [statements, setStatements] = React.useState<StatementsData | null>(null);
  const [code, setCode] = React.useState("GRP-01");
  const [name, setName] = React.useState("Primary Group");

  const load = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(`/api/consolidation?organizationId=${tenant.organizationId}`);
    if (res.ok) setData(await res.json());
  }, [tenant]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/consolidation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_group",
        organizationId: tenant.organizationId,
        code,
        name,
        reportingCurrency: "USD",
      }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Group error", description: d.message ?? "Error", variant: "error" });
    pushToast({ title: "Consolidation group created", variant: "success" });
    load();
  }

  async function viewStatements(groupId: string) {
    if (!tenant) return;
    const res = await fetch(`/api/consolidation?organizationId=${tenant.organizationId}&groupId=${groupId}`);
    if (res.ok) setStatements((await res.json()).statements);
  }

  return (
    <PageContainer
      title="Multi-Company Consolidation & Intercompany"
      description="Read-only consolidated statements across organization subsidiaries with auditable eliminations. Subsidiary ledgers are never mutated."
    >
      <Card>
        <CardHeader><CardTitle className="text-base">Create Consolidation Group</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createGroup} className="grid gap-3 sm:grid-cols-3">
            <TextInput label="Group Code" value={code} onChange={(e) => setCode(e.target.value)} required />
            <TextInput label="Group Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <div className="flex items-end"><Button type="submit"><Plus className="mr-1.5 h-4 w-4" /> Create Group</Button></div>
          </form>
          <div className="mt-4 space-y-2 text-sm">
            {(data?.groups ?? []).map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3">
                <div><span className="font-mono font-semibold">{g.code}</span> — {g.name} ({g.reportingCurrency})</div>
                <Button size="sm" variant="secondary" onClick={() => viewStatements(g.id)}>Run Consolidated Statements</Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {statements && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Consolidated Financial Summary</CardTitle>
            <CardDescription>{statements.memberCount} included subsidiary company(ies)</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
            <div><div className="text-xs text-[var(--text-secondary)]">Assets</div><MoneyDisplay amount={Number(statements.consolidated.assets)} /></div>
            <div><div className="text-xs text-[var(--text-secondary)]">Liabilities</div><MoneyDisplay amount={Number(statements.consolidated.liabilities)} /></div>
            <div><div className="text-xs text-[var(--text-secondary)]">Equity</div><MoneyDisplay amount={Number(statements.consolidated.equity)} /></div>
            <div><div className="text-xs text-[var(--text-secondary)]">Income</div><MoneyDisplay amount={Number(statements.consolidated.income)} /></div>
            <div><div className="text-xs text-[var(--text-secondary)]">Expenses</div><MoneyDisplay amount={Number(statements.consolidated.expenses)} /></div>
            <div><div className="text-xs text-[var(--text-secondary)]">Net Income</div><MoneyDisplay amount={Number(statements.consolidated.netIncome)} /></div>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
