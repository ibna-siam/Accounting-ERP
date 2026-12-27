"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckSquare,
  FilePlus2,
  HandCoins,
  Receipt,
  Settings2,
  Wallet,
} from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface ReportSummary {
  kpis: {
    pendingApprovalAmount: string;
    approvedUnpostedCommitment: string;
    postedExpenseTotal: string;
    outstandingReimbursementTotal: string;
    outstandingAdvancesTotal: string;
    overdueAdvancesCount: number;
    recoverableInputTaxOnExpenses: string;
  };
  reconciliation: {
    isLiabilityReconciled: boolean;
    isAdvanceReconciled: boolean;
    liabilityDifference: string;
    advanceDifference: string;
  };
}

const WORKSPACES = [
  { href: "/expenses/my-claims", title: "My Expense Claims", desc: "Draft, submit, and track your own claims.", icon: Receipt },
  { href: "/expenses/claims/new", title: "New Expense Claim", desc: "Standard, mileage, and per-diem lines with tax.", icon: FilePlus2 },
  { href: "/expenses/approvals", title: "Approval Queue", desc: "Manager & finance review with separation of duties.", icon: CheckSquare },
  { href: "/expenses/claims", title: "Company Claim Register", desc: "All claims, posting, and GL references.", icon: Wallet },
  { href: "/expenses/advances", title: "Employee Advances", desc: "Request, approve, disburse, and settle advances.", icon: HandCoins },
  { href: "/expenses/reimbursements", title: "Reimbursements", desc: "Full, partial, and multi-claim payments.", icon: Wallet },
  { href: "/expenses/categories", title: "Categories & Profiles", desc: "Account mapping, tax treatment, employees.", icon: Settings2 },
  { href: "/expenses/policies", title: "Policies & Settings", desc: "Limits, receipts, mileage, and per-diem rates.", icon: Settings2 },
  { href: "/expenses/reports", title: "Reports & Reconciliation", desc: "Expense-to-GL and advance reconciliation.", icon: BarChart3 },
];

export default function ExpensesOverviewPage() {
  const [summary, setSummary] = React.useState<ReportSummary | null>(null);

  useExpenseTenant(async ({ organizationId, companyId }) => {
    const res = await fetch(`/api/expenses/reports?organizationId=${organizationId}&companyId=${companyId}`);
    if (res.ok) setSummary(await res.json());
  });

  const k = summary?.kpis;

  return (
    <PageContainer
      title="Expense Management"
      description="Employee expense claims, approvals, advances, reimbursements, and Expense-to-GL reconciliation."
      actions={
        <Link href="/expenses/claims/new">
          <Button size="sm">
            <FilePlus2 className="mr-1.5 h-4 w-4" /> New Claim
          </Button>
        </Link>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Pending Approval", value: k?.pendingApprovalAmount, note: "Submitted, manager & finance review" },
          { label: "Approved, Not Posted", value: k?.approvedUnpostedCommitment, note: "Approved commitments awaiting GL posting" },
          { label: "Outstanding Reimbursements", value: k?.outstandingReimbursementTotal, note: "Posted employee liability balance" },
          { label: "Outstanding Advances", value: k?.outstandingAdvancesTotal, note: `${k?.overdueAdvancesCount ?? 0} overdue advance(s)` },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardHeader className="pb-2">
              <CardDescription>{kpi.label}</CardDescription>
              <CardTitle className="text-xl">
                <MoneyDisplay amount={Number(kpi.value ?? 0)} />
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-[var(--text-secondary)]">{kpi.note}</CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Subledger-to-GL Control</CardTitle>
            <CardDescription>
              Reimbursement liability and employee advance balances compared to posted General Ledger control accounts
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <StatusBadge status={summary?.reconciliation.isLiabilityReconciled !== false ? "reconciled" : "overdue"} />
            <StatusBadge status={summary?.reconciliation.isAdvanceReconciled !== false ? "reconciled" : "overdue"} />
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Posted Expenses</div>
            <div className="mt-1 font-semibold"><MoneyDisplay amount={Number(k?.postedExpenseTotal ?? 0)} /></div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Recoverable Input Tax on Expenses</div>
            <div className="mt-1 font-semibold"><MoneyDisplay amount={Number(k?.recoverableInputTaxOnExpenses ?? 0)} /></div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Liability / Advance Variance</div>
            <div className="mt-1 font-semibold">
              <MoneyDisplay amount={Number(summary?.reconciliation.liabilityDifference ?? 0)} /> /{" "}
              <MoneyDisplay amount={Number(summary?.reconciliation.advanceDifference ?? 0)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {WORKSPACES.map((w) => (
          <Card key={w.href}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <w.icon className="h-4 w-4 text-[var(--brand-primary)]" />
                {w.title}
              </CardTitle>
              <CardDescription>{w.desc}</CardDescription>
            </CardHeader>
            <CardContent className="flex justify-end">
              <Link href={w.href}>
                <Button variant="secondary" size="sm">
                  Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}
