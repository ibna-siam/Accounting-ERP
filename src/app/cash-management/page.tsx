"use client";

import * as React from "react";
import { Info } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";

interface CashSummary {
  totalCashBookBalance: string;
  totalBankBookBalance: string;
  totalCashAndBankPosition: string;
  accounts: Array<{
    id: string;
    accountName: string;
    bankName: string;
    accountType: string;
    accountNumberMasked: string | null;
    currencyCode: string;
    bookBalance: string;
    latestStatementBalance: string | null;
    latestStatementDate: string | null;
  }>;
}

export default function CashManagementPage() {
  const [summary, setSummary] = React.useState<CashSummary | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setLoading(true);
        const cRes = await fetch(`/api/cash-management?organizationId=${org.id}&companyId=${comp.id}`);
        setLoading(false);
        if (cRes.ok) setSummary(await cRes.json());
      }
    });
  }, []);

  const columns: ColumnDef<CashSummary["accounts"][number]>[] = [
    {
      key: "name",
      header: "Account",
      render: (r) => (
        <div>
          <span className="font-medium">{r.accountName}</span>
          <span className="ml-2 font-mono text-xs text-[var(--text-secondary)]">{r.accountNumberMasked ?? ""}</span>
        </div>
      ),
    },
    { key: "bank", header: "Institution", render: (r) => <span>{r.bankName}</span> },
    { key: "type", header: "Type", render: (r) => <span className="text-xs">{r.accountType}</span> },
    { key: "book", header: "GL Book Balance", align: "right", render: (r) => <MoneyDisplay amount={Number(r.bookBalance)} currency={r.currencyCode} /> },
    {
      key: "stmt",
      header: "Latest Statement Balance",
      align: "right",
      render: (r) =>
        r.latestStatementBalance !== null ? (
          <MoneyDisplay amount={Number(r.latestStatementBalance)} currency={r.currencyCode} />
        ) : (
          <span className="text-xs text-[var(--text-secondary)]">Not reconciled yet</span>
        ),
    },
  ];

  return (
    <PageContainer
      title="Cash Management"
      description="Consolidated cash and bank book position derived strictly from posted General Ledger entries."
    >
      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5 text-xs text-[var(--text-secondary)]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
        <p>
          <strong>Book vs. Statement Balance:</strong> GL Book Balances reflect posted accounting entries and are not
          live bank feeds. Statement balances reflect the latest imported/reconciled bank statement.
        </p>
      </div>

      {summary && (
        <>
          <div className="mb-5 grid gap-4 md:grid-cols-3">
            <Card><CardHeader className="pb-1"><CardDescription>Total Cash & Bank Position (Book)</CardDescription></CardHeader><CardContent className="text-xl font-semibold"><MoneyDisplay amount={Number(summary.totalCashAndBankPosition)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Bank Accounts (Book)</CardDescription></CardHeader><CardContent className="text-xl font-semibold"><MoneyDisplay amount={Number(summary.totalBankBookBalance)} /></CardContent></Card>
            <Card><CardHeader className="pb-1"><CardDescription>Cash Accounts (Book)</CardDescription></CardHeader><CardContent className="text-xl font-semibold"><MoneyDisplay amount={Number(summary.totalCashBookBalance)} /></CardContent></Card>
          </div>

          <DataTable
            data={summary.accounts}
            columns={columns}
            loading={loading}
            searchPlaceholder="Search cash and bank accounts..."
            searchFilter={(r, q) => r.accountName.toLowerCase().includes(q) || r.bankName.toLowerCase().includes(q)}
          />
        </>
      )}
    </PageContainer>
  );
}
