"use client";

import * as React from "react";
import { Ban, Check, CheckCheck, Link2, Unlink } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface StmtTxRow {
  id: string;
  bankAccountId: string;
  transactionDate: string;
  description: string;
  reference: string | null;
  signedAmount: string;
  currencyCode: string;
  matchingStatus: string;
  reconciliationStatus: string;
}

interface CandidateItem {
  journalLineId: string;
  journalNumber: string;
  transactionDate: string;
  description: string;
  signedAmount: string;
  score: number;
  reasons: string[];
}

interface CoaOption {
  id: string;
  code: string;
  name: string;
}

function mapMatchBadge(status: string): TransactionStatusType {
  if (status === "MATCHED") return "reconciled";
  if (status === "EXCLUDED") return "voided";
  return "draft";
}

export default function BankTransactionsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [transactions, setTransactions] = React.useState<StmtTxRow[]>([]);
  const [accounts, setAccounts] = React.useState<CoaOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [selectedTx, setSelectedTx] = React.useState<StmtTxRow | null>(null);
  const [candidates, setCandidates] = React.useState<CandidateItem[]>([]);
  const [counterpartAccountId, setCounterpartAccountId] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [txRes, accRes] = await Promise.all([
      fetch(`/api/banking/transactions?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (txRes.ok) setTransactions((await txRes.json()).transactions ?? []);
    if (accRes.ok) setAccounts((await accRes.json()).accounts ?? []);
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
        loadData(org.id, comp.id);
      }
    });
  }, [loadData]);

  async function inspectCandidates(tx: StmtTxRow) {
    setSelectedTx(tx);
    const res = await fetch(
      `/api/banking/transactions/${tx.id}/match?organizationId=${organizationId}&companyId=${companyId}`
    );
    if (res.ok) setCandidates((await res.json()).candidates ?? []);
  }

  async function handleMatch(txId: string, journalLineId: string) {
    const res = await fetch(`/api/banking/transactions/${txId}/match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "match", organizationId, companyId, journalLineId }),
    });
    if (res.ok) {
      pushToast({ title: "Matched to existing General Ledger entry (zero duplicate posting)", variant: "success" });
      setSelectedTx(null);
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Match failed", variant: "error" });
    }
  }

  async function handleCategorizeAndPost(txId: string) {
    if (!counterpartAccountId) return;
    const res = await fetch(`/api/banking/transactions/${txId}/match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "post",
        organizationId,
        companyId,
        counterpartAccountId,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Posted bank transaction to General Ledger via AccountingPostingService", variant: "success" });
      setSelectedTx(null);
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Posting failed", variant: "error" });
    }
  }

  async function handleUnmatch(txId: string) {
    const res = await fetch(`/api/banking/transactions/${txId}/match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "unmatch", organizationId, companyId, reason: "Manual unmatch" }),
    });
    if (res.ok) {
      pushToast({ title: "Statement transaction unmatched", variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Unmatch failed", variant: "error" });
    }
  }

  async function handleExclude(txId: string) {
    const res = await fetch(`/api/banking/transactions/${txId}/match`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "exclude", organizationId, companyId, reason: "Excluded duplicate/non-posting row" }),
    });
    if (res.ok) {
      pushToast({ title: "Statement transaction excluded", variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Exclude failed", variant: "error" });
    }
  }

  const columns: ColumnDef<StmtTxRow>[] = [
    { key: "date", header: "Date", render: (r) => <span className="tabular-nums text-xs">{r.transactionDate}</span> },
    {
      key: "desc",
      header: "Description",
      render: (r) => (
        <div>
          <span className="font-medium">{r.description}</span>
          {r.reference && <span className="ml-2 font-mono text-[11px] text-[var(--text-secondary)]">Ref: {r.reference}</span>}
        </div>
      ),
    },
    { key: "status", header: "Match Status", render: (r) => <StatusBadge status={mapMatchBadge(r.matchingStatus)} /> },
    { key: "amount", header: "Amount", align: "right", render: (r) => <MoneyDisplay amount={Number(r.signedAmount)} currency={r.currencyCode} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {r.matchingStatus !== "MATCHED" && r.matchingStatus !== "EXCLUDED" && (
            <>
              <Button size="sm" variant="secondary" onClick={() => inspectCandidates(r)}>
                <Link2 className="mr-1 h-3 w-3" /> Match / Post
              </Button>
              <Button size="sm" variant="ghost" onClick={() => handleExclude(r.id)}>
                <Ban className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          {r.matchingStatus === "MATCHED" && r.reconciliationStatus !== "RECONCILED" && (
            <Button size="sm" variant="ghost" onClick={() => handleUnmatch(r.id)}>
              <Unlink className="mr-1 h-3 w-3" /> Unmatch
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <PageContainer
      title="Bank Statement Transactions & Matching"
      description="Match imported bank statement rows against existing GL entries using deterministic rules, or categorize & post bank charges/interest."
    >
      {selectedTx && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Match or Categorize: {selectedTx.description}</CardTitle>
            <CardDescription>
              {selectedTx.transactionDate} • {selectedTx.currencyCode} {Number(selectedTx.signedAmount).toFixed(2)}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase text-[var(--text-secondary)]">
                Deterministic Match Candidates ({candidates.length})
              </p>
              {candidates.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">No exact-amount posted GL candidates found within date tolerance.</p>
              ) : (
                <div className="space-y-2">
                  {candidates.map((c) => (
                    <div key={c.journalLineId} className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-2.5 text-xs">
                      <div>
                        <span className="font-mono font-semibold">{c.journalNumber}</span> • {c.transactionDate} • {c.description}
                        <p className="text-[11px] text-[var(--text-secondary)]">Score {c.score}: {c.reasons.join(", ")}</p>
                      </div>
                      <Button size="sm" onClick={() => handleMatch(selectedTx.id, c.journalLineId)}>
                        <Check className="mr-1 h-3 w-3" /> Confirm Match
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase text-[var(--text-secondary)]">
                Or Categorize & Post New GL Entry (Bank Charge / Interest / Adjustment)
              </p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[260px] flex-1">
                  <Select
                    label="Counterpart Account"
                    value={counterpartAccountId}
                    onChange={(e) => setCounterpartAccountId(e.target.value)}
                    options={[
                      { value: "", label: "Select expense/income account..." },
                      ...accounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                    ]}
                  />
                </div>
                <Button size="sm" onClick={() => handleCategorizeAndPost(selectedTx.id)} disabled={!counterpartAccountId}>
                  <CheckCheck className="mr-1 h-3.5 w-3.5" /> Post & Match
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedTx(null)}>Close</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={transactions}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search statement transactions..."
        searchFilter={(r, q) => r.description.toLowerCase().includes(q) || (r.reference ?? "").toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
