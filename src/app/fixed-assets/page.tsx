"use client";

import * as React from "react";
import Link from "next/link";
import { Calculator, FolderCog, Plus, Scale } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface AssetRow {
  id: string;
  assetCode: string;
  name: string;
  acquisitionDate: string;
  currencyCode: string;
  capitalizedCost: string;
  accumulatedDepreciation: string;
  netBookValue: string;
  depreciationMethod: string;
  usefulLifeMonths: number;
  status: string;
}

interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

function mapAssetBadge(status: string): TransactionStatusType {
  if (status === "ACTIVE") return "posted";
  if (status === "FULLY_DEPRECIATED") return "reconciled";
  if (status === "DISPOSED" || status === "WRITTEN_OFF") return "voided";
  return "draft";
}

export default function FixedAssetsRegisterPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [assets, setAssets] = React.useState<AssetRow[]>([]);
  const [categories, setCategories] = React.useState<CategoryOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [categoryId, setCategoryId] = React.useState("");
  const [name, setName] = React.useState("");
  const [acquisitionDate, setAcquisitionDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [acquisitionCost, setAcquisitionCost] = React.useState("0.00");
  const [residualValue, setResidualValue] = React.useState("0.00");
  const [usefulLifeMonths, setUsefulLifeMonths] = React.useState("60");
  const [depreciationMethod, setDepreciationMethod] = React.useState<"STRAIGHT_LINE" | "DECLINING_BALANCE" | "DOUBLE_DECLINING_BALANCE">("STRAIGHT_LINE");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [aRes, cRes] = await Promise.all([
      fetch(`/api/fixed-assets?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/fixed-assets/categories?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (aRes.ok) setAssets((await aRes.json()).assets ?? []);
    if (cRes.ok) setCategories((await cRes.json()).categories ?? []);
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
    const res = await fetch("/api/fixed-assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        categoryId,
        name,
        acquisitionDate,
        acquisitionCost,
        residualValue,
        usefulLifeMonths: Number(usefulLifeMonths) || 60,
        depreciationMethod,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Draft fixed asset registered", variant: "success" });
      setShowCreate(false);
      setName("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to register asset", variant: "error" });
    }
  }

  const columns: ColumnDef<AssetRow>[] = [
    {
      key: "code",
      header: "Asset Code",
      render: (r) => (
        <Link href={`/fixed-assets/${r.id}`} className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline">
          {r.assetCode}
        </Link>
      ),
    },
    { key: "name", header: "Asset Name", render: (r) => <span className="font-medium">{r.name}</span> },
    { key: "method", header: "Method", render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.depreciationMethod.replaceAll("_", " ")} ({r.usefulLifeMonths}m)</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={mapAssetBadge(r.status)} /> },
    { key: "cost", header: "Cost", align: "right", render: (r) => <MoneyDisplay amount={Number(r.capitalizedCost)} currency={r.currencyCode} /> },
    { key: "depr", header: "Acc. Depr.", align: "right", render: (r) => <MoneyDisplay amount={Number(r.accumulatedDepreciation)} currency={r.currencyCode} /> },
    { key: "nbv", header: "Net Book Value", align: "right", render: (r) => <MoneyDisplay amount={Number(r.netBookValue)} currency={r.currencyCode} /> },
  ];

  return (
    <PageContainer
      title="Fixed Asset Register"
      description="Register, capitalize, depreciate, transfer, and dispose of company fixed assets integrated with the General Ledger."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/fixed-assets/categories"><Button variant="secondary" size="sm"><FolderCog className="mr-1.5 h-3.5 w-3.5" /> Categories</Button></Link>
          <Link href="/fixed-assets/depreciation"><Button variant="secondary" size="sm"><Calculator className="mr-1.5 h-3.5 w-3.5" /> Depreciation Runs</Button></Link>
          <Link href="/fixed-assets/reconciliation"><Button variant="secondary" size="sm"><Scale className="mr-1.5 h-3.5 w-3.5" /> GL Reconciliation</Button></Link>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Register Asset</Button>
        </div>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Register Draft Fixed Asset</CardTitle>
            <CardDescription>Draft assets do not affect the General Ledger until capitalized on the asset detail screen.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <Select
                label="Asset Category"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={[{ value: "", label: "Select category..." }, ...categories.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))]}
              />
              <TextInput label="Asset Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="MacBook Pro Fleet" />
              <TextInput label="Acquisition Date" type="date" required value={acquisitionDate} onChange={(e) => setAcquisitionDate(e.target.value)} />
              <TextInput label="Acquisition Cost" required value={acquisitionCost} onChange={(e) => setAcquisitionCost(e.target.value)} />
              <TextInput label="Residual Value" value={residualValue} onChange={(e) => setResidualValue(e.target.value)} />
              <TextInput label="Useful Life (Months)" type="number" required value={usefulLifeMonths} onChange={(e) => setUsefulLifeMonths(e.target.value)} />
              <Select
                label="Depreciation Method"
                value={depreciationMethod}
                onChange={(e) => setDepreciationMethod(e.target.value as "STRAIGHT_LINE" | "DECLINING_BALANCE" | "DOUBLE_DECLINING_BALANCE")}
                options={[
                  { value: "STRAIGHT_LINE", label: "Straight-Line" },
                  { value: "DECLINING_BALANCE", label: "Declining Balance" },
                  { value: "DOUBLE_DECLINING_BALANCE", label: "Double Declining Balance" },
                ]}
              />
              <div className="flex items-end gap-2 md:col-span-2">
                <Button type="submit" size="sm">Register Draft Asset</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={assets}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search asset code or name..."
        searchFilter={(r, q) => r.assetCode.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)}
      />
    </PageContainer>
  );
}
