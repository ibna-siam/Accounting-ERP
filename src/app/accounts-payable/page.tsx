"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { TextInput } from "@/components/ui/form-controls";

interface ApSummary {
  asOfDate: string;
  totalOutstanding: string;
  totalOverdue: string;
  partiallyPaidCount: number;
  paidCount: number;
  agingBuckets: {
    CURRENT: string;
    DAYS_1_30: string;
    DAYS_31_60: string;
    DAYS_61_90: string;
    DAYS_90_PLUS: string;
  };
  reconciliation: {
    apControlAccountId: string | null;
    subLedgerTotal: string;
    generalLedgerBalance: string;
    variance: string;
    isReconciled: boolean;
  };
  openBills: Array<{
    id: string;
    billNumber: string | null;
    supplierInvoiceNumber: string | null;
    supplierName: string;
    dueDate: string;
    outstandingBalance: string;
    agingBucket: string;
    daysOverdue: number;
  }>;
}

export default function AccountsPayablePage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [asOfDate, setAsOfDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = React.useState<ApSummary | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadAp = React.useCallback(async (orgId: string, compId: string, date: string) => {
    if (!orgId || !compId) return;
    setLoading(true);
    const res = await fetch(`/api/accounts-payable?organizationId=${orgId}&companyId=${compId}&asOfDate=${date}`);
    setLoading(false);
    if (res.ok) setSummary(await res.json());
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
        loadAp(org.id, comp.id, asOfDate);
      }
    });
  }, [loadAp, asOfDate]);

  const billColumns: ColumnDef<ApSummary["openBills"][number]>[] = [
    {
      key: "number",
      header: "Bill #",
      render: (r) => (
        <Link href={`/purchases/bills/${r.id}`} className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline">
          {r.billNumber ?? r.id.slice(0, 8)}
        </Link>
      ),
    },
    { key: "supplier", header: "Supplier", render: (r) => <span className="font-medium">{r.supplierName}</span> },
    { key: "dueDate", header: "Due Date", render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.dueDate}</span> },
    {
      key: "bucket",
      header: "Aging Bucket",
      render: (r) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {r.agingBucket.replaceAll("_", " ")} {r.daysOverdue > 0 ? `(${r.daysOverdue}d)` : ""}
        </span>
      ),
    },
    { key: "outstanding", header: "Outstanding", align: "right", render: (r) => <MoneyDisplay amount={Number(r.outstandingBalance)} /> },
  ];

  return (
    <PageContainer
      title="Accounts Payable & Aging"
      description="Real-time supplier payable aging and General Ledger AP control-account reconciliation."
      actions={
        <div className="w-44">
          <TextInput
            label="As of Date"
            type="date"
            value={asOfDate}
            onChange={(e) => {
              setAsOfDate(e.target.value);
              loadAp(organizationId, companyId, e.target.value);
            }}
          />
        </div>
      }
    >
      {summary && (
        <>
          <div className="mb-5 grid gap-4 md:grid-cols-3 lg:grid-cols-6">
            <Card><CardHeader className="pb-1"><CardDescription>Total Payable</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(summary.totalOutstanding)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Current</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(summary.agingBuckets.CURRENT)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>1–30 Days</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(summary.agingBuckets.DAYS_1_30)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>31–60 Days</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(summary.agingBuckets.DAYS_31_60)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>61–90 Days</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(summary.agingBuckets.DAYS_61_90)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>90+ Days</CardDescription></CardHeader><CardContent className="text-lg font-semibold text-[var(--danger)]"><MoneyDisplay amount={Number(summary.agingBuckets.DAYS_90_PLUS)} /></CardContent></Card>
          </div>

          <Card className="mb-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {summary.reconciliation.isReconciled ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-[var(--warning)]" />
                )}
                AP Control-Account Reconciliation
              </CardTitle>
              <CardDescription>
                Compares AP Sub-ledger open supplier bills against posted General Ledger activity on the configured AP control account.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm md:grid-cols-3">
              <div><p className="text-xs text-[var(--text-secondary)]">Sub-ledger Open Bills</p><p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.subLedgerTotal)} /></p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">General Ledger AP Balance</p><p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.generalLedgerBalance)} /></p></div>
              <div><p className="text-xs text-[var(--text-secondary)]">Variance</p><p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.variance)} /></p></div>
            </CardContent>
          </Card>

          <DataTable
            data={summary.openBills}
            columns={billColumns}
            loading={loading}
            searchPlaceholder="Search open bills by number or supplier..."
            searchFilter={(r, q) =>
              (r.billNumber ?? "").toLowerCase().includes(q) || r.supplierName.toLowerCase().includes(q)
            }
          />
        </>
      )}
    </PageContainer>
  );
}
