"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, RotateCcw } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/lib/stores/ui-store";

interface ReconWorkspace {
  session: {
    id: string;
    statementStartDate: string;
    statementEndDate: string;
    status: string;
  };
  bankAccount: { accountName: string; currencyCode: string };
  summary: {
    statementClosingBalance: string;
    bookClosingBalance: string;
    depositsInTransit: string;
    outstandingPayments: string;
    adjustedBankBalance: string;
    reconciliationDifference: string;
    isBalanced: boolean;
  };
  matchedCount: number;
  unmatchedStatementCount: number;
  unmatchedBookItems: Array<{
    journalLineId: string;
    journalNumber: string;
    transactionDate: string;
    description: string;
    signedAmount: string;
    classification: string;
  }>;
}

export default function ReconciliationWorkspacePage() {
  const params = useParams<{ id: string }>();
  const reconId = params?.id ?? "";
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [workspace, setWorkspace] = React.useState<ReconWorkspace | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadWorkspace = React.useCallback(async (orgId: string, compId: string) => {
    if (!orgId || !compId || !reconId) return;
    setLoading(true);
    const res = await fetch(`/api/banking/reconciliations/${reconId}?organizationId=${orgId}&companyId=${compId}`);
    setLoading(false);
    if (res.ok) setWorkspace(await res.json());
  }, [reconId]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadWorkspace(org.id, comp.id);
      }
    });
  }, [loadWorkspace]);

  async function handleComplete() {
    const res = await fetch(`/api/banking/reconciliations/${reconId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "complete", organizationId, companyId }),
    });
    if (res.ok) {
      pushToast({ title: "Reconciliation completed and locked", variant: "success" });
      loadWorkspace(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Cannot complete reconciliation", variant: "error" });
    }
  }

  async function handleReopen() {
    const res = await fetch(`/api/banking/reconciliations/${reconId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reopen", organizationId, companyId, reason: "Authorized audit reopening" }),
    });
    if (res.ok) {
      pushToast({ title: "Reconciliation reopened with audit log", variant: "success" });
      loadWorkspace(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Cannot reopen reconciliation", variant: "error" });
    }
  }

  if (loading || !workspace) {
    return (
      <PageContainer title="Reconciliation Workspace" description="Loading session...">
        <Card><CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">Loading...</CardContent></Card>
      </PageContainer>
    );
  }

  const ccy = workspace.bankAccount.currencyCode;

  return (
    <PageContainer
      title={`Reconcile: ${workspace.bankAccount.accountName}`}
      description={`Period ${workspace.session.statementStartDate} → ${workspace.session.statementEndDate}`}
      actions={
        <div className="flex items-center gap-2">
          <Link href="/banking/reconciliation">
            <Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button>
          </Link>
          <StatusBadge status={workspace.session.status === "RECONCILED" ? "reconciled" : "draft"} />
          {workspace.session.status !== "RECONCILED" ? (
            <Button size="sm" onClick={handleComplete} disabled={!workspace.summary.isBalanced || workspace.unmatchedStatementCount > 0}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Complete Reconciliation
            </Button>
          ) : (
            <Button size="sm" variant="secondary" onClick={handleReopen}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reopen
            </Button>
          )}
        </div>
      }
    >
      <div className="mb-5 grid gap-4 md:grid-cols-3 lg:grid-cols-5">
        <Card><CardHeader className="pb-1"><CardDescription>Statement Closing</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(workspace.summary.statementClosingBalance)} currency={ccy} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>+ Deposits in Transit</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(workspace.summary.depositsInTransit)} currency={ccy} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>- Outstanding Payments</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(workspace.summary.outstandingPayments)} currency={ccy} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>GL Book Closing</CardDescription></CardHeader><CardContent className="text-lg font-semibold"><MoneyDisplay amount={Number(workspace.summary.bookClosingBalance)} currency={ccy} /></CardContent></Card>
        <Card>
          <CardHeader className="pb-1"><CardDescription>Remaining Difference</CardDescription></CardHeader>
          <CardContent className={`text-lg font-semibold ${workspace.summary.isBalanced ? "text-[var(--success)]" : "text-[var(--danger)]"}`}>
            <MoneyDisplay amount={Number(workspace.summary.reconciliationDifference)} currency={ccy} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Unmatched Book Items ({workspace.unmatchedBookItems.length})</CardTitle>
          <CardDescription>
            Matched Statement Rows: {workspace.matchedCount} • Unmatched Statement Rows: {workspace.unmatchedStatementCount}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workspace.unmatchedBookItems.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No outstanding deposits in transit or payments.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {workspace.unmatchedBookItems.map((item) => (
                <div key={item.journalLineId} className="flex items-center justify-between border-b border-[var(--border-subtle)]/60 py-2">
                  <div>
                    <span className="font-mono font-semibold">{item.journalNumber}</span> • {item.transactionDate} • {item.description}
                    <span className="ml-2 text-[11px] text-[var(--text-secondary)]">({item.classification.replaceAll("_", " ")})</span>
                  </div>
                  <MoneyDisplay amount={Number(item.signedAmount)} currency={ccy} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
