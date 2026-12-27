"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { TextInput } from "@/components/ui/form-controls";

interface ArSummary {
  asOfDate: string;
  paymentAllocationEnabled: boolean;
  totalOutstanding: string;
  totalOverdue: string;
  agingBuckets: {
    CURRENT: string;
    DAYS_1_30: string;
    DAYS_31_60: string;
    DAYS_61_90: string;
    DAYS_90_PLUS: string;
  };
  reconciliation: {
    arControlAccountId: string | null;
    subLedgerTotal: string;
    generalLedgerBalance: string;
    variance: string;
    isReconciled: boolean;
  };
  customers: Array<{
    customerId: string;
    customerName: string;
    invoiceCount: number;
    outstanding: string;
    overdue: string;
  }>;
  openInvoices: Array<{
    id: string;
    invoiceNumber: string | null;
    customerId: string;
    customerName: string;
    issueDate: string;
    dueDate: string;
    total: string;
    outstandingBalance: string;
    agingBucket: string;
    daysOverdue: number;
  }>;
}

export default function AccountsReceivablePage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [asOfDate, setAsOfDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = React.useState<ArSummary | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadAr = React.useCallback(async (orgId: string, compId: string, date: string) => {
    if (!orgId || !compId) return;
    setLoading(true);
    const res = await fetch(
      `/api/sales/ar?organizationId=${orgId}&companyId=${compId}&asOfDate=${date}`
    );
    setLoading(false);
    if (res.ok) {
      setSummary(await res.json());
    }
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
        loadAr(org.id, comp.id, asOfDate);
      }
    });
  }, [loadAr, asOfDate]);

  const invoiceColumns: ColumnDef<ArSummary["openInvoices"][number]>[] = [
    {
      key: "number",
      header: "Invoice #",
      render: (r) => (
        <Link href={`/sales/invoices/${r.id}`} className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline">
          {r.invoiceNumber ?? r.id.slice(0, 8)}
        </Link>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (r) => <span className="font-medium">{r.customerName}</span>,
    },
    {
      key: "dueDate",
      header: "Due Date",
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.dueDate}</span>,
    },
    {
      key: "bucket",
      header: "Aging Bucket",
      render: (r) => (
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {r.agingBucket.replaceAll("_", " ")} {r.daysOverdue > 0 ? `(${r.daysOverdue}d)` : ""}
        </span>
      ),
    },
    {
      key: "outstanding",
      header: "Outstanding",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.outstandingBalance)} />,
    },
  ];

  return (
    <PageContainer
      title="Accounts Receivable & Aging"
      description="Real-time customer receivable aging and General Ledger AR control-account reconciliation."
      actions={
        <div className="w-44">
          <TextInput
            label="As of Date"
            type="date"
            value={asOfDate}
            onChange={(e) => {
              setAsOfDate(e.target.value);
              loadAr(organizationId, companyId, e.target.value);
            }}
          />
        </div>
      }
    >
      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
        <p>
          <strong>Payment Allocation Active:</strong> Outstanding balances reflect issued invoices less posted credit
          notes and allocated customer receipts.{" "}
          <Link href="/sales/receipts" className="font-medium text-[var(--accent-primary)] hover:underline">
            Record or allocate customer receipts →
          </Link>
        </p>
      </div>

      {summary && (
        <>
          <div className="mb-5 grid gap-4 md:grid-cols-3 lg:grid-cols-6">
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Total Outstanding</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                <MoneyDisplay amount={Number(summary.totalOutstanding)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>Current</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                <MoneyDisplay amount={Number(summary.agingBuckets.CURRENT)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>1–30 Days</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                <MoneyDisplay amount={Number(summary.agingBuckets.DAYS_1_30)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>31–60 Days</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                <MoneyDisplay amount={Number(summary.agingBuckets.DAYS_31_60)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>61–90 Days</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold">
                <MoneyDisplay amount={Number(summary.agingBuckets.DAYS_61_90)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardDescription>90+ Days</CardDescription>
              </CardHeader>
              <CardContent className="text-lg font-semibold text-[var(--danger)]">
                <MoneyDisplay amount={Number(summary.agingBuckets.DAYS_90_PLUS)} />
              </CardContent>
            </Card>
          </div>

          <Card className="mb-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                {summary.reconciliation.isReconciled ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-[var(--warning)]" />
                )}
                AR Control-Account Reconciliation
              </CardTitle>
              <CardDescription>
                Compares AR Sub-ledger open invoices against posted General Ledger activity on the configured AR control account.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm md:grid-cols-3">
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Sub-ledger Open Invoices</p>
                <p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.subLedgerTotal)} /></p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-secondary)]">General Ledger AR Balance</p>
                <p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.generalLedgerBalance)} /></p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Variance</p>
                <p className="font-semibold"><MoneyDisplay amount={Number(summary.reconciliation.variance)} /></p>
              </div>
            </CardContent>
          </Card>

          <DataTable
            data={summary.openInvoices}
            columns={invoiceColumns}
            loading={loading}
            searchPlaceholder="Search open invoices by number or customer..."
            searchFilter={(r, q) =>
              (r.invoiceNumber ?? "").toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q)
            }
          />
        </>
      )}
    </PageContainer>
  );
}
