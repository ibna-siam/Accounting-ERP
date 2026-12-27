"use client";

import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface ReconRow {
  id: string;
  bankAccountId: string;
  statementStartDate: string;
  statementEndDate: string;
  statementClosingBalance: string;
  bookClosingBalance: string;
  reconciliationDifference: string;
  status: string;
}

interface BankOption {
  id: string;
  accountName: string;
}

function mapReconBadge(status: string): TransactionStatusType {
  if (status === "RECONCILED") return "reconciled";
  if (status === "REOPENED") return "awaiting_approval";
  return "draft";
}

export default function BankReconciliationPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [reconciliations, setReconciliations] = React.useState<ReconRow[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<BankOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [bankAccountId, setBankAccountId] = React.useState("");
  const [statementStartDate, setStatementStartDate] = React.useState(() => new Date().toISOString().slice(0, 8) + "01");
  const [statementEndDate, setStatementEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [statementClosingBalance, setStatementClosingBalance] = React.useState("0.00");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [rRes, bRes] = await Promise.all([
      fetch(`/api/banking/reconciliations?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/banking/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (rRes.ok) setReconciliations((await rRes.json()).reconciliations ?? []);
    if (bRes.ok) setBankAccounts((await bRes.json()).accounts ?? []);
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
        loadData(org.id, comp.id);
      }
    });
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/banking/reconciliations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        bankAccountId,
        statementStartDate,
        statementEndDate,
        statementClosingBalance,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Reconciliation session started", variant: "success" });
      setShowCreate(false);
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to start reconciliation", variant: "error" });
    }
  }

  const columns: ColumnDef<ReconRow>[] = [
    {
      key: "period",
      header: "Statement Period",
      render: (r) => (
        <Link href={`/banking/reconciliation/${r.id}`} className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline">
          {r.statementStartDate} → {r.statementEndDate}
        </Link>
      ),
    },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={mapReconBadge(r.status)} /> },
    { key: "stmt", header: "Statement Closing", align: "right", render: (r) => <MoneyDisplay amount={Number(r.statementClosingBalance)} /> },
    { key: "book", header: "Book Closing", align: "right", render: (r) => <MoneyDisplay amount={Number(r.bookClosingBalance)} /> },
    { key: "diff", header: "Difference", align: "right", render: (r) => <MoneyDisplay amount={Number(r.reconciliationDifference)} /> },
  ];

  return (
    <PageContainer
      title="Bank Reconciliation"
      description="Reconcile bank statement closing balances against General Ledger book balances with exact difference verification."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Start Reconciliation
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>New Reconciliation Session</CardTitle>
            <CardDescription>A session can only be marked complete when the reconciliation difference is exactly 0.00.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-4">
              <Select
                label="Bank Account"
                required
                value={bankAccountId}
                onChange={(e) => setBankAccountId(e.target.value)}
                options={[{ value: "", label: "Select account..." }, ...bankAccounts.map((b) => ({ value: b.id, label: b.accountName }))]}
              />
              <TextInput label="Statement Start Date" type="date" required value={statementStartDate} onChange={(e) => setStatementStartDate(e.target.value)} />
              <TextInput label="Statement End Date" type="date" required value={statementEndDate} onChange={(e) => setStatementEndDate(e.target.value)} />
              <TextInput label="Statement Closing Balance" required value={statementClosingBalance} onChange={(e) => setStatementClosingBalance(e.target.value)} />
              <div className="flex items-end gap-2 md:col-span-4">
                <Button type="submit" size="sm">Create Session</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={reconciliations}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search reconciliation periods..."
        searchFilter={(r, q) => r.statementStartDate.includes(q) || r.statementEndDate.includes(q)}
      />
    </PageContainer>
  );
}
