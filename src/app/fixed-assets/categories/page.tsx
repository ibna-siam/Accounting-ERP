"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface CategoryRow {
  id: string;
  code: string;
  name: string;
  defaultDepreciationMethod: string;
  defaultUsefulLifeMonths: number;
  status: string;
}

interface CoaOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

export default function AssetCategoriesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [categories, setCategories] = React.useState<CategoryRow[]>([]);
  const [accounts, setAccounts] = React.useState<CoaOption[]>([]);
  const [showCreate, setShowCreate] = React.useState(false);

  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [assetAccountId, setAssetAccountId] = React.useState("");
  const [accumulatedDepreciationAccountId, setAccumulatedDepreciationAccountId] = React.useState("");
  const [depreciationExpenseAccountId, setDepreciationExpenseAccountId] = React.useState("");
  const [disposalGainAccountId, setDisposalGainAccountId] = React.useState("");
  const [disposalLossAccountId, setDisposalLossAccountId] = React.useState("");
  const [defaultUsefulLifeMonths, setDefaultUsefulLifeMonths] = React.useState("60");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [cRes, aRes] = await Promise.all([
      fetch(`/api/fixed-assets/categories?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (cRes.ok) setCategories((await cRes.json()).categories ?? []);
    if (aRes.ok) setAccounts((await aRes.json()).accounts ?? []);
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
    const res = await fetch("/api/fixed-assets/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        organizationId,
        companyId,
        code,
        name,
        assetAccountId,
        accumulatedDepreciationAccountId,
        depreciationExpenseAccountId,
        disposalGainAccountId,
        disposalLossAccountId,
        defaultUsefulLifeMonths: Number(defaultUsefulLifeMonths) || 60,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Asset category created", variant: "success" });
      setShowCreate(false);
      setCode("");
      setName("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create category", variant: "error" });
    }
  }

  const assetAccs = accounts.filter((a) => a.category === "ASSET");
  const expenseAccs = accounts.filter((a) => a.category === "EXPENSE");
  const incomeAccs = accounts.filter((a) => a.category === "INCOME");

  const columns: ColumnDef<CategoryRow>[] = [
    { key: "code", header: "Code", render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: "name", header: "Category Name", render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "method", header: "Default Method", render: (r) => <span className="text-xs">{r.defaultDepreciationMethod.replaceAll("_", " ")}</span> },
    { key: "life", header: "Default Life", render: (r) => <span className="tabular-nums text-xs">{r.defaultUsefulLifeMonths} months</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "ACTIVE" ? "posted" : "voided"} /> },
  ];

  return (
    <PageContainer
      title="Fixed Asset Categories"
      description="Map each fixed asset category to validated Chart of Accounts entries for capitalization, depreciation, and disposal."
      actions={
        <div className="flex items-center gap-2">
          <Link href="/fixed-assets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}><Plus className="mr-1.5 h-3.5 w-3.5" /> New Category</Button>
        </div>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Create Asset Category</CardTitle>
            <CardDescription>All 5 accounts are validated against your company&apos;s active Chart of Accounts.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <TextInput label="Category Code" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="IT-EQUIP" />
              <TextInput label="Category Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Computer & IT Equipment" />
              <TextInput label="Default Useful Life (Months)" type="number" required value={defaultUsefulLifeMonths} onChange={(e) => setDefaultUsefulLifeMonths(e.target.value)} />
              <Select label="Fixed Asset Account (Asset)" required value={assetAccountId} onChange={(e) => setAssetAccountId(e.target.value)} options={[{ value: "", label: "Select..." }, ...assetAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
              <Select label="Accumulated Depreciation (Contra-Asset)" required value={accumulatedDepreciationAccountId} onChange={(e) => setAccumulatedDepreciationAccountId(e.target.value)} options={[{ value: "", label: "Select..." }, ...assetAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
              <Select label="Depreciation Expense (Expense)" required value={depreciationExpenseAccountId} onChange={(e) => setDepreciationExpenseAccountId(e.target.value)} options={[{ value: "", label: "Select..." }, ...expenseAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
              <Select label="Disposal Gain Account (Income)" required value={disposalGainAccountId} onChange={(e) => setDisposalGainAccountId(e.target.value)} options={[{ value: "", label: "Select..." }, ...incomeAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
              <Select label="Disposal Loss Account (Expense)" required value={disposalLossAccountId} onChange={(e) => setDisposalLossAccountId(e.target.value)} options={[{ value: "", label: "Select..." }, ...expenseAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]} />
              <div className="flex items-end gap-2">
                <Button type="submit" size="sm">Create Category</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={categories}
        columns={columns}
        searchPlaceholder="Search categories..."
        searchFilter={(r, q) => r.code.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
