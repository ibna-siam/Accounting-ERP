"use client";

import * as React from "react";
import { Plus, RotateCcw } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface TransferRow {
  id: string;
  transferDate: string;
  reference: string | null;
  description: string;
  currencyCode: string;
  amount: string;
  status: string;
  journalEntryId: string | null;
}

interface BankOption {
  id: string;
  accountName: string;
  currencyCode: string;
}

export default function BankTransfersPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [transfers, setTransfers] = React.useState<TransferRow[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<BankOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [sourceBankAccountId, setSourceBankAccountId] = React.useState("");
  const [destinationBankAccountId, setDestinationBankAccountId] = React.useState("");
  const [transferDate, setTransferDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = React.useState("0.00");
  const [description, setDescription] = React.useState("");
  const [reference, setReference] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [tRes, bRes] = await Promise.all([
      fetch(`/api/banking/transfers?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/banking/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (tRes.ok) setTransfers((await tRes.json()).transfers ?? []);
    if (bRes.ok) setBankAccounts((await bRes.json()).accounts ?? []);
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/banking/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        organizationId,
        companyId,
        sourceBankAccountId,
        destinationBankAccountId,
        transferDate,
        amount,
        description,
        reference: reference.trim() || null,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Bank transfer posted (Dr Destination / Cr Source)", variant: "success" });
      setShowCreate(false);
      setAmount("0.00");
      setDescription("");
      setReference("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to post bank transfer", variant: "error" });
    }
  }

  async function handleReverse(transferId: string) {
    const res = await fetch("/api/banking/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reverse",
        organizationId,
        companyId,
        transferId,
        reason: "User-initiated bank transfer reversal",
        reversalDate: new Date().toISOString().slice(0, 10),
      }),
    });
    if (res.ok) {
      pushToast({ title: "Bank transfer reversed via AccountingPostingService", variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to reverse transfer", variant: "error" });
    }
  }

  const columns: ColumnDef<TransferRow>[] = [
    { key: "date", header: "Date", render: (r) => <span className="tabular-nums text-xs">{r.transferDate}</span> },
    { key: "ref", header: "Reference", render: (r) => <span className="font-mono text-xs">{r.reference ?? "—"}</span> },
    { key: "desc", header: "Description", render: (r) => <span className="font-medium">{r.description}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "POSTED" ? "posted" : "voided"} /> },
    { key: "amount", header: "Amount", align: "right", render: (r) => <MoneyDisplay amount={Number(r.amount)} currency={r.currencyCode} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.status === "POSTED" ? (
          <Button size="sm" variant="ghost" onClick={() => handleReverse(r.id)}>
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reverse
          </Button>
        ) : null,
    },
  ];

  return (
    <PageContainer
      title="Bank Transfers"
      description="Transfer funds between active same-currency company bank and cash accounts through the General Ledger."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> New Transfer
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Record Bank Transfer</CardTitle>
            <CardDescription>Debits Destination Bank/Cash Account and credits Source Bank/Cash Account atomically.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <Select
                label="From (Source Account)"
                required
                value={sourceBankAccountId}
                onChange={(e) => setSourceBankAccountId(e.target.value)}
                options={[{ value: "", label: "Select source..." }, ...bankAccounts.map((b) => ({ value: b.id, label: `${b.accountName} (${b.currencyCode})` }))]}
              />
              <Select
                label="To (Destination Account)"
                required
                value={destinationBankAccountId}
                onChange={(e) => setDestinationBankAccountId(e.target.value)}
                options={[{ value: "", label: "Select destination..." }, ...bankAccounts.map((b) => ({ value: b.id, label: `${b.accountName} (${b.currencyCode})` }))]}
              />
              <TextInput label="Transfer Date" type="date" required value={transferDate} onChange={(e) => setTransferDate(e.target.value)} />
              <TextInput label="Amount" required value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TextInput label="Description" required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Treasury sweep" />
              <TextInput label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} />
              <div className="flex items-end gap-2 md:col-span-3">
                <Button type="submit" size="sm">Post Transfer</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={transfers}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search transfers..."
        searchFilter={(r, q) => r.description.toLowerCase().includes(q) || (r.reference ?? "").toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
