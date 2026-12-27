"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, FileDown, FilePlus2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { claimStatusBadge, useExpenseTenant } from "@/components/expenses/expense-client";

interface ClaimRow {
  claim: {
    id: string;
    claimNumber: string;
    claimDate: string;
    businessPurpose: string;
    claimedTotalAmount: string;
    approvedTotalAmount: string;
    rejectedTotalAmount: string;
    reimbursableBalance: string;
    status: string;
    journalEntryId: string | null;
  };
  employeeName: string;
  employeeNumber: string;
}

export default function AllExpenseClaimsPage() {
  const [claims, setClaims] = React.useState<ClaimRow[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("");

  const tenant = useExpenseTenant();

  const loadClaims = React.useCallback(async () => {
    if (!tenant) return;
    const qs = new URLSearchParams({
      organizationId: tenant.organizationId,
      companyId: tenant.companyId,
    });
    if (statusFilter) qs.set("status", statusFilter);
    const res = await fetch(`/api/expenses/claims?${qs.toString()}`);
    if (res.ok) setClaims((await res.json()).claims ?? []);
  }, [tenant, statusFilter]);

  React.useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  return (
    <PageContainer
      title="Company Expense Claim Register"
      description="All employee expense claims across the company with lifecycle status, approval totals, and GL references."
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
          <Link href="/expenses/claims/new">
            <Button size="sm">
              <FilePlus2 className="mr-1.5 h-4 w-4" /> New Claim
            </Button>
          </Link>
        </div>
      }
    >
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Expense Claims</CardTitle>
            <CardDescription>Click any claim number to inspect lines, receipts, approvals, posting, and PDF export</CardDescription>
          </div>
          <div className="w-56">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: "", label: "All Statuses" },
                { value: "DRAFT", label: "Draft" },
                { value: "MANAGER_REVIEW", label: "Manager Review" },
                { value: "FINANCE_REVIEW", label: "Finance Review" },
                { value: "APPROVED", label: "Approved" },
                { value: "PARTIALLY_APPROVED", label: "Partially Approved" },
                { value: "REIMBURSEMENT_PENDING", label: "Reimbursement Pending" },
                { value: "REIMBURSED", label: "Reimbursed" },
                { value: "REJECTED", label: "Rejected" },
                { value: "CANCELLED", label: "Cancelled" },
              ]}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {!claims.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No expense claims match the selected filter.</p>
          ) : (
            claims.map(({ claim: c, employeeName, employeeNumber }) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <Link href={`/expenses/claims/${c.id}`} className="font-mono font-semibold underline">
                    {c.claimNumber}
                  </Link>{" "}
                  — {employeeName} ({employeeNumber}) · {c.businessPurpose} · {c.claimDate}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Claimed: <MoneyDisplay amount={Number(c.claimedTotalAmount)} />
                  </span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    Approved: <MoneyDisplay amount={Number(c.approvedTotalAmount)} />
                  </span>
                  <span className="font-semibold">
                    Due: <MoneyDisplay amount={Number(c.reimbursableBalance)} />
                  </span>
                  <StatusBadge status={claimStatusBadge(c.status)} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
