"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, XCircle } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { claimStatusBadge, newIdempotencyKey, useExpenseTenant } from "@/components/expenses/expense-client";

interface ClaimRow {
  claim: {
    id: string;
    claimNumber: string;
    claimDate: string;
    businessPurpose: string;
    claimedTotalAmount: string;
    approvedTotalAmount: string;
    status: string;
    hasDuplicateWarning: boolean;
  };
  employeeName: string;
  employeeNumber: string;
}

export default function ExpenseApprovalsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [claims, setClaims] = React.useState<ClaimRow[]>([]);
  const [comment, setComment] = React.useState("");

  const loadQueue = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(
      `/api/expenses/claims?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`
    );
    if (!res.ok) return;
    const all: ClaimRow[] = (await res.json()).claims ?? [];
    setClaims(
      all.filter(({ claim }) =>
        ["SUBMITTED", "MANAGER_REVIEW", "FINANCE_REVIEW", "APPROVED", "PARTIALLY_APPROVED"].includes(
          claim.status
        )
      )
    );
  }, [tenant]);

  React.useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function act(claimId: string, payload: Record<string, unknown>, label: string) {
    if (!tenant) return;
    const res = await fetch(`/api/expenses/claims/${claimId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        ...payload,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Action rejected", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: label, variant: "success" });
    loadQueue();
  }

  return (
    <PageContainer
      title="Expense Approval & Posting Queue"
      description="Manager review, finance review, and authoritative GL posting with separation-of-duties enforcement."
      actions={
        <Link href="/expenses">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Overview
          </Button>
        </Link>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending Review &amp; Posting</CardTitle>
          <CardDescription>Self-approval is blocked by default; rejections require a mandatory reason</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <TextInput label="Approval Comment / Rejection Reason" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Applies to Approve / Reject actions below" />
          {!claims.length ? (
            <p className="text-sm text-[var(--text-secondary)]">Approval queue is clear.</p>
          ) : (
            claims.map(({ claim: c, employeeName, employeeNumber }) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                <div>
                  <Link href={`/expenses/claims/${c.id}`} className="font-mono font-semibold underline">
                    {c.claimNumber}
                  </Link>{" "}
                  — {employeeName} ({employeeNumber}) · {c.businessPurpose} · {c.claimDate}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MoneyDisplay amount={Number(c.claimedTotalAmount)} />
                  <StatusBadge status={claimStatusBadge(c.status)} />
                  {["SUBMITTED", "MANAGER_REVIEW", "FINANCE_REVIEW"].includes(c.status) && (
                    <>
                      <Button size="sm" variant="secondary" onClick={() => act(c.id, { action: "approve", comments: comment || null }, "Claim approved")}>
                        <Check className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => act(c.id, { action: "reject", reason: comment || "Rejected by reviewer" }, "Claim rejected")}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  {(c.status === "APPROVED" || c.status === "PARTIALLY_APPROVED") && (
                    <Button size="sm" onClick={() => act(c.id, { action: "post", idempotencyKey: newIdempotencyKey("post") }, "Claim posted to GL")}>
                      Post to GL
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
