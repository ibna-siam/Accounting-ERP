"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, FileDown, Paperclip, Send, XCircle } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { claimStatusBadge, newIdempotencyKey, useExpenseTenant } from "@/components/expenses/expense-client";

interface ClaimDetail {
  claim: {
    id: string;
    claimNumber: string;
    claimDate: string;
    businessPurpose: string;
    status: string;
    claimedTotalAmount: string;
    approvedTotalAmount: string;
    rejectedTotalAmount: string;
    recoverableTaxTotal: string;
    settledViaAdvanceAmount: string;
    reimbursedAmount: string;
    reimbursableBalance: string;
    policyWarnings: string[];
    policyExceptionReason: string | null;
    rejectionReason: string | null;
    hasDuplicateWarning: boolean;
    journalEntryId: string | null;
  };
  employee: {
    employeeNumber: string;
    displayName: string;
    departmentCode: string | null;
    costCenterCode: string | null;
  };
  lines: Array<{
    line: {
      id: string;
      lineNumber: number;
      expenseDate: string;
      merchantName: string | null;
      description: string;
      lineType: string;
      totalAmount: string;
      approvedAmount: string;
      recoverableTaxAmount: string;
      lineStatus: string;
    };
    categoryCode: string;
    categoryName: string;
  }>;
  approvals: Array<{
    id: string;
    stage: string;
    decision: string;
    comments: string | null;
    createdAt: string;
  }>;
  receipts: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    isDuplicateFingerprint: boolean;
  }>;
}

export default function ExpenseClaimDetailPage() {
  const { id } = useParams<{ id: string }>();
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [detail, setDetail] = React.useState<ClaimDetail | null>(null);
  const [reason, setReason] = React.useState("");
  const [budgetOverrideReason, setBudgetOverrideReason] = React.useState("");
  const [receiptFileName, setReceiptFileName] = React.useState("");

  const loadDetail = React.useCallback(async () => {
    if (!tenant || !id) return;
    const res = await fetch(
      `/api/expenses/claims/${id}?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`
    );
    if (res.ok) setDetail(await res.json());
  }, [tenant, id]);

  React.useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function runAction(payload: Record<string, unknown>, successMsg: string) {
    if (!tenant || !id) return;
    const res = await fetch(`/api/expenses/claims/${id}`, {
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
      pushToast({ title: "Action failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: successMsg, variant: "success" });
    loadDetail();
  }

  async function handleAttachReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || !id || !receiptFileName.trim()) return;
    const res = await fetch("/api/expenses/receipts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        claimId: id,
        fileName: receiptFileName.trim(),
        mimeType: "application/pdf",
        sizeBytes: 1024,
        contentFingerprint: `manual-${receiptFileName.trim().toLowerCase()}`,
        requestPresignedUpload: true,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Receipt registration failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({
      title: d.receipt.isDuplicateFingerprint ? "Receipt registered (duplicate fingerprint flagged)" : "Receipt attached",
      variant: d.receipt.isDuplicateFingerprint ? "info" : "success",
    });
    setReceiptFileName("");
    loadDetail();
  }

  const c = detail?.claim;

  return (
    <PageContainer
      title={c ? `Expense Claim ${c.claimNumber}` : "Expense Claim"}
      description={
        detail
          ? `${detail.employee.displayName} (${detail.employee.employeeNumber}) · ${detail.claim.businessPurpose}`
          : "Loading claim details..."
      }
      actions={
        <div className="flex flex-wrap gap-2">
          {tenant && c && (
            <a
              href={`/api/expenses/reports?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}&format=pdf&claimId=${c.id}`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary" size="sm">
                <FileDown className="mr-1.5 h-4 w-4" /> PDF
              </Button>
            </a>
          )}
          <Link href="/expenses/claims">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
            </Button>
          </Link>
        </div>
      }
    >
      {c && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Status</CardDescription>
                <CardTitle><StatusBadge status={claimStatusBadge(c.status)} /></CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[var(--text-secondary)]">Date: {c.claimDate}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Claimed Total</CardDescription>
                <CardTitle className="text-xl"><MoneyDisplay amount={Number(c.claimedTotalAmount)} /></CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[var(--text-secondary)]">
                Recoverable Tax: <MoneyDisplay amount={Number(c.recoverableTaxTotal)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Approved Total</CardDescription>
                <CardTitle className="text-xl"><MoneyDisplay amount={Number(c.approvedTotalAmount)} /></CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[var(--text-secondary)]">
                Rejected: <MoneyDisplay amount={Number(c.rejectedTotalAmount)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Reimbursable Balance</CardDescription>
                <CardTitle className="text-xl"><MoneyDisplay amount={Number(c.reimbursableBalance)} /></CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[var(--text-secondary)]">
                Paid: <MoneyDisplay amount={Number(c.reimbursedAmount)} /> · Advance: <MoneyDisplay amount={Number(c.settledViaAdvanceAmount)} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Workflow Actions</CardTitle>
              <CardDescription>All transitions and GL postings are enforced server-side with separation of duties</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <TextInput label="Exception / Rejection / Comment" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional comment or mandatory rejection/exception reason" />
                <TextInput label="Budget Override Reason (if blocking)" value={budgetOverrideReason} onChange={(e) => setBudgetOverrideReason(e.target.value)} placeholder="Required only when overriding a blocking budget" />
              </div>
              <div className="flex flex-wrap gap-2">
                {(c.status === "DRAFT" || c.status === "REJECTED") && (
                  <Button size="sm" onClick={() => runAction({ action: "submit", policyExceptionReason: reason || null }, "Claim submitted")}>
                    <Send className="mr-1.5 h-4 w-4" /> Submit for Review
                  </Button>
                )}
                {(c.status === "MANAGER_REVIEW" || c.status === "FINANCE_REVIEW") && (
                  <>
                    <Button size="sm" onClick={() => runAction({ action: "approve", comments: reason || null }, "Claim approved")}>
                      <Check className="mr-1.5 h-4 w-4" /> Approve
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => runAction({ action: "reject", reason: reason || "Rejected" }, "Claim rejected")}>
                      <XCircle className="mr-1.5 h-4 w-4" /> Reject
                    </Button>
                  </>
                )}
                {(c.status === "APPROVED" || c.status === "PARTIALLY_APPROVED") && (
                  <Button
                    size="sm"
                    onClick={() =>
                      runAction(
                        {
                          action: "post",
                          budgetOverrideReason: budgetOverrideReason || null,
                          idempotencyKey: newIdempotencyKey("post"),
                        },
                        "Claim posted to General Ledger"
                      )
                    }
                  >
                    Post to General Ledger
                  </Button>
                )}
                {(c.status === "SUBMITTED" || c.status === "MANAGER_REVIEW") && (
                  <Button size="sm" variant="secondary" onClick={() => runAction({ action: "withdraw", reason: reason || null }, "Claim withdrawn to Draft")}>
                    Withdraw
                  </Button>
                )}
              </div>
              {c.policyWarnings?.length > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                  <strong>Policy Warnings:</strong> {c.policyWarnings.join(" ")}
                </div>
              )}
              {c.rejectionReason && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs">
                  <strong>Rejection Reason:</strong> {c.rejectionReason}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Expense Lines</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {detail.lines.map(({ line: l, categoryCode, categoryName }) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                  <div>
                    <span className="font-mono font-semibold">L{l.lineNumber}</span> · {l.expenseDate} · {categoryCode} ({categoryName}) — {l.description}
                    {l.merchantName ? ` · ${l.merchantName}` : ""}
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span>Type: {l.lineType}</span>
                    <span>Claimed: <MoneyDisplay amount={Number(l.totalAmount)} /></span>
                    <span className="font-semibold">Approved: <MoneyDisplay amount={Number(l.approvedAmount)} /></span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Paperclip className="h-4 w-4" /> Supporting Receipts (Neon Object Storage)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleAttachReceipt} className="flex flex-wrap items-end gap-2">
                <div className="min-w-[240px] flex-1">
                  <TextInput label="Receipt File Name" value={receiptFileName} onChange={(e) => setReceiptFileName(e.target.value)} placeholder="hotel-receipt.pdf" required />
                </div>
                <Button type="submit" size="sm">Register Attachment</Button>
              </form>
              {detail.receipts.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-2.5 text-xs">
                  <span>{r.fileName} ({r.mimeType}, {r.sizeBytes} B)</span>
                  {r.isDuplicateFingerprint && (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                      Duplicate Receipt Fingerprint
                    </span>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Approval &amp; Audit History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {detail.approvals.map((a) => (
                <div key={a.id} className="flex flex-wrap justify-between rounded border border-[var(--border-subtle)] p-2.5">
                  <span><strong>{a.stage}</strong> — {a.decision}{a.comments ? `: ${a.comments}` : ""}</span>
                  <span className="text-[var(--text-secondary)]">{a.createdAt}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
