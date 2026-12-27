"use client";

import * as React from "react";
import { Archive, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface BankAccountRow {
  id: string;
  accountName: string;
  bankName: string;
  accountNumberMasked: string | null;
  accountType: string;
  currencyCode: string;
  status: string;
  bookBalance: string;
  latestStatementBalance: string | null;
}

interface CoaOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

export default function BankAccountsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [accounts, setAccounts] = React.useState<BankAccountRow[]>([]);
  const [coaAssets, setCoaAssets] = React.useState<CoaOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [linkedAccountId, setLinkedAccountId] = React.useState("");
  const [accountName, setAccountName] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [accountType, setAccountType] = React.useState<"CHECKING" | "SAVINGS" | "CASH" | "CREDIT_CARD" | "OTHER">("CHECKING");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [bRes, coaRes] = await Promise.all([
      fetch(`/api/banking/accounts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (bRes.ok) setAccounts((await bRes.json()).accounts ?? []);
    if (coaRes.ok) {
      const list: CoaOption[] = (await coaRes.json()).accounts ?? [];
      setCoaAssets(list.filter((a) => a.category === "ASSET"));
    }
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
    const res = await fetch("/api/banking/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        linkedAccountId,
        accountName,
        bankName,
        accountNumber: accountNumber.trim() || null,
        accountType,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Bank account created (account number masked)", variant: "success" });
      setShowCreate(false);
      setAccountName("");
      setBankName("");
      setAccountNumber("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create bank account", variant: "error" });
    }
  }

  async function handleArchive(id: string) {
    const res = await fetch(`/api/banking/accounts/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "archive", organizationId, companyId }),
    });
    if (res.ok) {
      pushToast({ title: "Bank account deactivated", variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to deactivate bank account", variant: "error" });
    }
  }

  const columns: ColumnDef<BankAccountRow>[] = [
    {
      key: "name",
      header: "Account Name",
      render: (r) => (
        <div>
          <span className="font-medium text-[var(--text-primary)]">{r.accountName}</span>
          <span className="ml-2 font-mono text-xs text-[var(--text-secondary)]">
            {r.accountNumberMasked ?? "No number"}
          </span>
        </div>
      ),
    },
    { key: "bank", header: "Institution", render: (r) => <span>{r.bankName}</span> },
    { key: "type", header: "Type", render: (r) => <span className="text-xs">{r.accountType}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "ACTIVE" ? "posted" : "voided"} /> },
    {
      key: "bookBalance",
      header: "GL Book Balance",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.bookBalance)} currency={r.currencyCode} />,
    },
    {
      key: "stmtBalance",
      header: "Latest Statement",
      align: "right",
      render: (r) =>
        r.latestStatementBalance !== null ? (
          <MoneyDisplay amount={Number(r.latestStatementBalance)} currency={r.currencyCode} />
        ) : (
          <span className="text-xs text-[var(--text-secondary)]">—</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.status === "ACTIVE" ? (
          <Button size="sm" variant="ghost" onClick={() => handleArchive(r.id)}>
            <Archive className="mr-1 h-3.5 w-3.5" /> Deactivate
          </Button>
        ) : null,
    },
  ];

  return (
    <PageContainer
      title="Bank & Cash Accounts"
      description="Manage company bank and cash accounts linked to your Chart of Accounts. Book balances reflect posted GL entries."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Bank Account
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Link Bank / Cash Account</CardTitle>
            <CardDescription>Full account numbers are automatically masked before storage.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <TextInput label="Account Name" required value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="Operating Checking" />
              <TextInput label="Bank / Institution" required value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="First Republic" />
              <TextInput label="Account Number (Masked on Save)" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
              <Select
                label="Account Type"
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as "CHECKING" | "SAVINGS" | "CASH" | "CREDIT_CARD" | "OTHER")}
                options={[
                  { value: "CHECKING", label: "Checking" },
                  { value: "SAVINGS", label: "Savings" },
                  { value: "CASH", label: "Cash on Hand" },
                  { value: "CREDIT_CARD", label: "Credit Card" },
                  { value: "OTHER", label: "Other" },
                ]}
              />
              <Select
                label="Linked Chart of Accounts (Asset)"
                required
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select Asset Account..." },
                  ...coaAssets.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <div className="flex items-end gap-2">
                <Button type="submit" size="sm">Create Account</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={accounts}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search bank accounts..."
        searchFilter={(r, q) => r.accountName.toLowerCase().includes(q) || r.bankName.toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
