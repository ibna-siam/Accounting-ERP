"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, FileDown } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface ExpenseReportData {
  kpis: {
    pendingApprovalAmount: string;
    approvedUnpostedCommitment: string;
    postedExpenseTotal: string;
    outstandingReimbursementTotal: string;
    outstandingAdvancesTotal: string;
    overdueAdvancesCount: number;
    recoverableInputTaxOnExpenses: string;
    publishedBudgetTotal: string;
  };
  reconciliation: {
    subledgerReimbursementLiability: string;
    glReimbursementLiability: string;
    liabilityDifference: string;
    isLiabilityReconciled: boolean;
    subledgerAdvanceAsset: string;
    glAdvanceAsset: string;
    advanceDifference: string;
    isAdvanceReconciled: boolean;
  };
  employeeSummaries: Array<{
    employeeNumber: string;
    employeeName: string;
    claimedTotal: string;
    postedTotal: string;
    outstandingReimbursement: string;
  }>;
  expenseByCategory: Array<{ code: string; name: string; amount: string }>;
  expenseByDepartment: Array<{ department: string; amount: string }>;
  expenseByCostCenter: Array<{ costCenter: string; amount: string }>;
}

export default function ExpenseReportsPage() {
  const [data, setData] = React.useState<ExpenseReportData | null>(null);
  const tenant = useExpenseTenant(async ({ organizationId, companyId }) => {
    const res = await fetch(`/api/expenses/reports?organizationId=${organizationId}&companyId=${companyId}`);
    if (res.ok) setData(await res.json());
  });

  return (
    <PageContainer
      title="Expense Reports & GL Reconciliation"
      description="Authoritative summaries derived from posted expense claims, advances, reimbursements, budgets, tax, and General Ledger balances."
      actions={
        <div className="flex flex-wrap gap-2">
          {tenant && (
            <a
              href={`/api/expenses/reports?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}&format=csv`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary" size="sm">
                <FileDown className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            </a>
          )}
          <Link href="/expenses">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Overview
            </Button>
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Reimbursement Liability vs GL</CardTitle>
              <CardDescription>Posted claim balances vs Employee Reimbursement Liability account</CardDescription>
            </div>
            <StatusBadge status={data?.reconciliation.isLiabilityReconciled !== false ? "reconciled" : "overdue"} />
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between"><span>Subledger Balance</span><MoneyDisplay amount={Number(data?.reconciliation.subledgerReimbursementLiability ?? 0)} /></div>
            <div className="flex justify-between"><span>GL Control Balance</span><MoneyDisplay amount={Number(data?.reconciliation.glReimbursementLiability ?? 0)} /></div>
            <div className="flex justify-between font-semibold"><span>Variance</span><MoneyDisplay amount={Number(data?.reconciliation.liabilityDifference ?? 0)} /></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Employee Advances vs GL</CardTitle>
              <CardDescription>Outstanding advances vs Employee Advance Asset account</CardDescription>
            </div>
            <StatusBadge status={data?.reconciliation.isAdvanceReconciled !== false ? "reconciled" : "overdue"} />
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex justify-between"><span>Subledger Advance Balance</span><MoneyDisplay amount={Number(data?.reconciliation.subledgerAdvanceAsset ?? 0)} /></div>
            <div className="flex justify-between"><span>GL Advance Asset Balance</span><MoneyDisplay amount={Number(data?.reconciliation.glAdvanceAsset ?? 0)} /></div>
            <div className="flex justify-between font-semibold"><span>Variance</span><MoneyDisplay amount={Number(data?.reconciliation.advanceDifference ?? 0)} /></div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expense by Category</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!data?.expenseByCategory.length ? (
              <p className="text-[var(--text-secondary)]">No posted category expenses yet.</p>
            ) : (
              data.expenseByCategory.map((c) => (
                <div key={c.code} className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span>{c.code} — {c.name}</span>
                  <MoneyDisplay amount={Number(c.amount)} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Employee Expense Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!data?.employeeSummaries.length ? (
              <p className="text-[var(--text-secondary)]">No employee claim data yet.</p>
            ) : (
              data.employeeSummaries.map((e) => (
                <div key={e.employeeNumber} className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span>{e.employeeNumber} — {e.employeeName}</span>
                  <span>
                    Posted: <MoneyDisplay amount={Number(e.postedTotal)} /> · Due: <MoneyDisplay amount={Number(e.outstandingReimbursement)} />
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Expense by Department</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!data?.expenseByDepartment.length ? (
              <p className="text-[var(--text-secondary)]">No department totals yet.</p>
            ) : (
              data.expenseByDepartment.map((d) => (
                <div key={d.department} className="flex justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <span>{d.department}</span>
                  <MoneyDisplay amount={Number(d.amount)} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Budget &amp; Input Tax Summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between"><span>Published Budget Total</span><MoneyDisplay amount={Number(data?.kpis.publishedBudgetTotal ?? 0)} /></div>
            <div className="flex justify-between"><span>Posted Expenses</span><MoneyDisplay amount={Number(data?.kpis.postedExpenseTotal ?? 0)} /></div>
            <div className="flex justify-between"><span>Approved Commitments (Unposted)</span><MoneyDisplay amount={Number(data?.kpis.approvedUnpostedCommitment ?? 0)} /></div>
            <div className="flex justify-between"><span>Recoverable Input Tax on Expenses</span><MoneyDisplay amount={Number(data?.kpis.recoverableInputTaxOnExpenses ?? 0)} /></div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
