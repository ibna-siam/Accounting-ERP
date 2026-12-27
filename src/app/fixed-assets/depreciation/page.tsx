"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface RunRow {
  id: string;
  periodKey: string;
  runDate: string;
  assetCount: number;
  totalDepreciation: string;
  status: string;
  journalEntryId: string | null;
}

export default function DepreciationRunsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [runs, setRuns] = React.useState<RunRow[]>([]);
  const now = new Date();
  const [periodYear, setPeriodYear] = React.useState(String(now.getUTCFullYear()));
  const [periodMonth, setPeriodMonth] = React.useState(String(now.getUTCMonth() + 1));

  const loadRuns = React.useCallback(async (orgId: string, compId: string) => {
    const res = await fetch(`/api/fixed-assets/depreciation/runs?organizationId=${orgId}&companyId=${compId}`);
    if (res.ok) setRuns((await res.json()).runs ?? []);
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
        loadRuns(org.id, comp.id);
      }
    });
  }, [loadRuns]);

  async function handlePostRun(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fixed-assets/depreciation/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post",
        organizationId,
        companyId,
        periodYear: Number(periodYear),
        periodMonth: Number(periodMonth),
      }),
    });
    if (res.ok) {
      pushToast({ title: "Depreciation run posted atomically to General Ledger", variant: "success" });
      loadRuns(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Depreciation run failed", variant: "error" });
    }
  }

  async function handleReverse(runId: string) {
    const res = await fetch("/api/fixed-assets/depreciation/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reverse",
        organizationId,
        companyId,
        runId,
        reason: "User-initiated depreciation run reversal",
        reversalDate: new Date().toISOString().slice(0, 10),
      }),
    });
    if (res.ok) {
      pushToast({ title: "Depreciation run reversed via AccountingPostingService", variant: "success" });
      loadRuns(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Reversal failed", variant: "error" });
    }
  }

  const columns: ColumnDef<RunRow>[] = [
    { key: "period", header: "Period", render: (r) => <span className="font-mono text-xs font-semibold">{r.periodKey}</span> },
    { key: "date", header: "Run Date", render: (r) => <span className="tabular-nums text-xs">{r.runDate}</span> },
    { key: "count", header: "Assets", align: "right", render: (r) => <span className="tabular-nums">{r.assetCount}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "POSTED" ? "posted" : "voided"} /> },
    { key: "total", header: "Total Depreciation", align: "right", render: (r) => <MoneyDisplay amount={Number(r.totalDepreciation)} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.status === "POSTED" ? (
          <Button size="sm" variant="ghost" onClick={() => handleReverse(r.id)}>
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reverse
          </Button>
        ) : null,
    },
  ];

  return (
    <PageContainer
      title="Depreciation Runs"
      description="Post monthly depreciation across all eligible active fixed assets (Dr Depreciation Expense / Cr Accumulated Depreciation)."
      actions={<Link href="/fixed-assets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>}
    >
      <Card className="mb-5">
        <CardHeader>
          <CardTitle>Execute Monthly Depreciation Run</CardTitle>
          <CardDescription>Prevents duplicate posting for the same asset and period; enforces accounting period lock dates.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePostRun} className="flex flex-wrap items-end gap-3">
            <div className="w-32"><TextInput label="Year" type="number" required value={periodYear} onChange={(e) => setPeriodYear(e.target.value)} /></div>
            <div className="w-28"><TextInput label="Month (1-12)" type="number" required value={periodMonth} onChange={(e) => setPeriodMonth(e.target.value)} /></div>
            <Button type="submit" size="sm"><Play className="mr-1.5 h-3.5 w-3.5" /> Post Depreciation Run</Button>
          </form>
        </CardContent>
      </Card>

      <DataTable
        data={runs}
        columns={columns}
        searchPlaceholder="Search depreciation periods..."
        searchFilter={(r, q) => r.periodKey.includes(q)}
      />
    </PageContainer>
  );
}
