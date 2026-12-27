"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, FilePlus2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { claimStatusBadge, useExpenseTenant } from "@/components/expenses/expense-client";

interface ClaimRow {
  claim: {
    id: string;
    claimNumber: string;
    claimDate: string;
    businessPurpose: string;
    claimedTotalAmount: string;
    approvedTotalAmount: string;
    reimbursableBalance: string;
    status: string;
    hasDuplicateWarning: boolean;
  };
  employeeName: string;
  employeeNumber: string;
}

export default function MyExpenseClaimsPage() {
  const [claims, setClaims] = React.useState<ClaimRow[]>([]);
  const [loaded, setLoaded] = React.useState(false);

  useExpenseTenant(async ({ organizationId, companyId }) => {
    const res = await fetch(
      `/api/expenses/claims?organizationId=${organizationId}&companyId=${companyId}&onlyMine=true`
    );
    if (res.ok) setClaims((await res.json()).claims ?? []);
    setLoaded(true);
  });

  return (
    <PageContainer
      title="My Expense Claims"
      description="View and manage expense claims linked to your employee profile."
      actions={
        <div className="flex flex-wrap gap-2">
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
        <CardHeader>
          <CardTitle className="text-base">Personal Claim History</CardTitle>
          <CardDescription>
            Employees only see their own expense claims unless granted company-wide review permissions
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {!loaded ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading claims...</p>
          ) : !claims.length ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No personal expense claims yet. Ensure an active employee expense profile is linked to your account.
            </p>
          ) : (
            claims.map(({ claim: c }) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <Link href={`/expenses/claims/${c.id}`} className="font-mono font-semibold underline">
                    {c.claimNumber}
                  </Link>{" "}
                  — {c.businessPurpose} · {c.claimDate}
                  {c.hasDuplicateWarning && (
                    <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-xs text-amber-700 dark:text-amber-300">
                      Duplicate Check
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Claimed: <MoneyDisplay amount={Number(c.claimedTotalAmount)} />
                  </span>
                  <span className="font-semibold">
                    Balance: <MoneyDisplay amount={Number(c.reimbursableBalance)} />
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
