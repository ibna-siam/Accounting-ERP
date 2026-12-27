"use client";

import * as React from "react";
import Decimal from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { DebitCreditDisplay, MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { CurrencyInput, DateInput, FormSection, Select, Textarea, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface LineDraft {
  key: string;
  accountId: string;
  description: string;
  debitAmount: string;
  creditAmount: string;
}

interface JournalRow {
  id: string;
  journalNumber: number;
  transactionDate: string;
  description: string;
  sourceType: string;
  status: string;
  totalDebit: string;
  totalCredit: string;
}

export default function JournalEntriesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [accounts, setAccounts] = React.useState<{ id: string; code: string; name: string }[]>([]);
  const [journals, setJournals] = React.useState<JournalRow[]>([]);
  const [transactionDate, setTransactionDate] = React.useState("2026-12-21");
  const [referenceNumber, setReferenceNumber] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [lines, setLines] = React.useState<LineDraft[]>([
    { key: "l1", accountId: "", description: "", debitAmount: "0.00", creditAmount: "0.00" },
    { key: "l2", accountId: "", description: "", debitAmount: "0.00", creditAmount: "0.00" },
  ]);

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
    const [accRes, jrnRes] = await Promise.all([
      fetch(`/api/accounting/accounts?${qs.toString()}`),
      fetch(`/api/accounting/journals?${qs.toString()}`),
    ]);
    if (accRes.ok) {
      const a = await accRes.json();
      setAccounts(a.items ?? []);
    }
    if (jrnRes.ok) {
      const j = await jrnRes.json();
      setJournals(j.items ?? []);
    }
  }, []);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (res.ok) {
        const d = await res.json();
        const org = d.organizations?.[0];
        const comp = d.companies?.[0];
        if (org?.id && comp?.id) {
          setOrganizationId(org.id);
          setCompanyId(comp.id);
          loadData(org.id, comp.id);
        }
      }
    });
  }, [loadData]);

  const totalDebit = lines.reduce((acc, l) => acc.plus(new Decimal(l.debitAmount || 0)), new Decimal(0));
  const totalCredit = lines.reduce((acc, l) => acc.plus(new Decimal(l.creditAmount || 0)), new Decimal(0));
  const isBalanced = totalDebit.gt(0) && totalDebit.equals(totalCredit);

  const submitJournal = async (postImmediately: boolean) => {
    const res = await fetch("/api/accounting/journals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        transactionDate,
        referenceNumber: referenceNumber || null,
        description,
        postImmediately,
        idempotencyKey: postImmediately ? `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` : undefined,
        lines: lines.map((l) => ({
          accountId: l.accountId,
          description: l.description || null,
          debitAmount: l.debitAmount || "0",
          creditAmount: l.creditAmount || "0",
        })),
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Journal rejected", description: j.error?.message, variant: "error" });
      return;
    }
    pushToast({
      title: postImmediately ? "Journal posted to General Ledger" : "Draft journal saved",
      description: `JRN-${j.journalEntry.journalNumber}`,
      variant: "success",
    });
    loadData(organizationId, companyId);
  };

  const columns: ColumnDef<JournalRow>[] = [
    {
      key: "number",
      header: "Journal #",
      render: (r) => <span className="font-mono text-xs font-medium">JRN-{r.journalNumber}</span>,
    },
    {
      key: "date",
      header: "Date",
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.transactionDate}</span>,
    },
    {
      key: "description",
      header: "Description",
      render: (r) => <span className="text-sm font-medium text-[var(--text-primary)]">{r.description}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <StatusBadge status={r.status === "POSTED" ? "posted" : r.status === "REVERSED" ? "voided" : "draft"} />
      ),
    },
    {
      key: "total",
      header: "Amount",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.totalDebit)} />,
    },
  ];

  return (
    <PageContainer title="Journal Entries" description="Double-entry journal drafting, posting, and immutable ledger history.">
      <div className="space-y-5">
        <FormSection title="New Journal Entry" description="All postings execute atomically through AccountingPostingService with exact decimal math.">
          <DateInput label="Transaction Date" required value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} />
          <TextInput label="Reference" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="ADJ-2026-12" />
          <div className="md:col-span-2">
            <Textarea label="Description" required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Narration for this journal entry..." />
          </div>
        </FormSection>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Journal Lines</CardTitle>
              <CardDescription>
                {isBalanced ? "Balanced (Debits = Credits)" : `Out of balance by ${totalDebit.minus(totalCredit).abs().toFixed(4)}`}
              </CardDescription>
            </div>
            <DebitCreditDisplay debit={totalDebit.toNumber()} credit={totalCredit.toNumber()} />
          </CardHeader>
          <CardContent className="space-y-3">
            {lines.map((line, idx) => (
              <div key={line.key} className="grid grid-cols-1 gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3 md:grid-cols-12 items-end">
                <div className="md:col-span-4">
                  <Select
                    label={`Line ${idx + 1} Account`}
                    value={line.accountId}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x) => (x.key === line.key ? { ...x, accountId: e.target.value } : x)))
                    }
                    options={[
                      { value: "", label: "Select account..." },
                      ...accounts.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
                    ]}
                  />
                </div>
                <div className="md:col-span-3">
                  <TextInput
                    label="Line Memo"
                    value={line.description}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x) => (x.key === line.key ? { ...x, description: e.target.value } : x)))
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <CurrencyInput
                    label="Debit"
                    value={line.debitAmount}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x) => (x.key === line.key ? { ...x, debitAmount: e.target.value } : x)))
                    }
                  />
                </div>
                <div className="md:col-span-2">
                  <CurrencyInput
                    label="Credit"
                    value={line.creditAmount}
                    onChange={(e) =>
                      setLines((prev) => prev.map((x) => (x.key === line.key ? { ...x, creditAmount: e.target.value } : x)))
                    }
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={lines.length <= 2}
                    onClick={() => setLines((prev) => prev.filter((x) => x.key !== line.key))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { key: `l-${Date.now()}`, accountId: "", description: "", debitAmount: "0.00", creditAmount: "0.00" },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" disabled={!companyId || !isBalanced} onClick={() => submitJournal(false)}>
                  Save Draft
                </Button>
                <Button type="button" variant="primary" disabled={!companyId || !isBalanced} onClick={() => submitJournal(true)}>
                  Post Journal
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <DataTable
          data={journals}
          columns={columns}
          emptyTitle="No journal entries yet"
          emptyDescription="Create and post balanced journal entries above once Phase 5 migrations are applied."
        />
      </div>
    </PageContainer>
  );
}
