"use client";

import * as React from "react";
import { Lock } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { FormSection, Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface AccountRow {
  id: string;
  code: string;
  name: string;
  category: string;
  subtype: string;
  normalBalance: string;
  isSystem: boolean;
  isPostable: boolean;
  status: string;
}

export default function ChartOfAccountsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [accounts, setAccounts] = React.useState<AccountRow[]>([]);
  const [categoryFilter, setCategoryFilter] = React.useState("");
  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("ASSET");
  const [subtype, setSubtype] = React.useState("Current Assets");
  const [loading, setLoading] = React.useState(false);

  const loadAccounts = React.useCallback(async (orgId: string, compId: string, cat?: string) => {
    if (!orgId || !compId) return;
    const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
    if (cat) qs.set("category", cat);
    const res = await fetch(`/api/accounting/accounts?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setAccounts(data.items ?? []);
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
          loadAccounts(org.id, comp.id);
        }
      }
    });
  }, [loadAccounts]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch("/api/accounting/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, companyId, code, name, category, subtype }),
    });
    setLoading(false);
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Unable to create account", description: j.error?.message, variant: "error" });
      return;
    }
    setCode("");
    setName("");
    pushToast({ title: "Account created", description: `${j.account.code} · ${j.account.name}`, variant: "success" });
    loadAccounts(organizationId, companyId, categoryFilter);
  };

  const columns: ColumnDef<AccountRow>[] = [
    {
      key: "code",
      header: "Code",
      sortable: true,
      sortValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-medium">{r.code}</span>,
    },
    {
      key: "name",
      header: "Account Name",
      sortable: true,
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-2">
          <span className="font-medium text-[var(--text-primary)]">{r.name}</span>
          {r.isSystem && (
            <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
              <Lock className="h-2.5 w-2.5" />
              System
            </span>
          )}
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.category} · {r.subtype}</span>,
    },
    {
      key: "normal",
      header: "Normal",
      render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.normalBalance}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status === "ACTIVE" ? "posted" : "draft"} />,
    },
  ];

  return (
    <PageContainer
      title="Chart of Accounts"
      description="Company-scoped account hierarchy, classifications, and posting eligibility."
    >
      <div className="space-y-5">
        <form onSubmit={onCreate}>
          <FormSection title="Create Account" description="Requires authenticated company access and accounts.create permission.">
            <TextInput label="Account Code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="1010" />
            <TextInput label="Account Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Operating Checking" />
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={[
                { value: "ASSET", label: "Assets" },
                { value: "LIABILITY", label: "Liabilities" },
                { value: "EQUITY", label: "Equity" },
                { value: "INCOME", label: "Income" },
                { value: "EXPENSE", label: "Expenses" },
              ]}
            />
            <TextInput label="Subtype" required value={subtype} onChange={(e) => setSubtype(e.target.value)} placeholder="Current Assets" />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" loading={loading} disabled={!companyId}>
                Create Account
              </Button>
            </div>
          </FormSection>
        </form>

        <DataTable
          data={accounts}
          columns={columns}
          searchPlaceholder="Search account code or name..."
          searchFilter={(r, q) => r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
          emptyTitle="No accounts loaded"
          emptyDescription="Sign in to a company with applied Phase 5 migrations or create your first account above."
          toolbarExtra={
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                loadAccounts(organizationId, companyId, e.target.value);
              }}
              className="h-9 py-1 text-xs"
              options={[
                { value: "", label: "All Categories" },
                { value: "ASSET", label: "Assets" },
                { value: "LIABILITY", label: "Liabilities" },
                { value: "EQUITY", label: "Equity" },
                { value: "INCOME", label: "Income" },
                { value: "EXPENSE", label: "Expenses" },
              ]}
            />
          }
        />
      </div>
    </PageContainer>
  );
}
