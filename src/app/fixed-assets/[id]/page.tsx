"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Trash2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface AssetDetail {
  id: string;
  assetCode: string;
  name: string;
  status: string;
  currencyCode: string;
  acquisitionDate: string;
  capitalizationDate: string | null;
  capitalizedCost: string;
  residualValue: string;
  accumulatedDepreciation: string;
  netBookValue: string;
  depreciationMethod: string;
  usefulLifeMonths: number;
  location: string | null;
  department: string | null;
  schedule: Array<{
    periodKey: string;
    openingCarryingAmount: string;
    depreciationExpense: string;
    accumulatedDepreciation: string;
    closingCarryingAmount: string;
  }>;
}

interface CoaOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

export default function FixedAssetDetailPage() {
  const params = useParams<{ id: string }>();
  const assetId = params?.id ?? "";
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [asset, setAsset] = React.useState<AssetDetail | null>(null);
  const [accounts, setAccounts] = React.useState<CoaOption[]>([]);
  const [creditAccountId, setCreditAccountId] = React.useState("");
  const [showDispose, setShowDispose] = React.useState(false);
  const [proceeds, setProceeds] = React.useState("0.00");
  const [proceedsAccountId, setProceedsAccountId] = React.useState("");
  const [disposalReason, setDisposalReason] = React.useState("");

  const loadDetail = React.useCallback(async (orgId: string, compId: string) => {
    const [aRes, coaRes] = await Promise.all([
      fetch(`/api/fixed-assets/${assetId}?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (aRes.ok) setAsset((await aRes.json()).asset);
    if (coaRes.ok) setAccounts((await coaRes.json()).accounts ?? []);
  }, [assetId]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadDetail(org.id, comp.id);
      }
    });
  }, [loadDetail]);

  async function handleCapitalize() {
    if (!creditAccountId) return;
    const res = await fetch(`/api/fixed-assets/${assetId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "capitalize",
        organizationId,
        companyId,
        capitalizationDate: new Date().toISOString().slice(0, 10),
        mode: "DIRECT_ACQUISITION",
        creditAccountId,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Asset capitalized and posted to General Ledger", variant: "success" });
      loadDetail(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Capitalization failed", variant: "error" });
    }
  }

  async function handleDispose(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/fixed-assets/disposals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "dispose",
        organizationId,
        companyId,
        assetId,
        disposalDate: new Date().toISOString().slice(0, 10),
        disposalType: Number(proceeds) > 0 ? "SALE" : "WRITE_OFF",
        disposalReason,
        proceeds,
        proceedsAccountId: Number(proceeds) > 0 ? proceedsAccountId : null,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Asset disposed and gain/loss posted to GL", variant: "success" });
      setShowDispose(false);
      loadDetail(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Disposal failed", variant: "error" });
    }
  }

  if (!asset) {
    return (
      <PageContainer title="Fixed Asset Detail" description="Loading asset...">
        <Card><CardContent className="py-10 text-center text-xs text-[var(--text-secondary)]">Loading...</CardContent></Card>
      </PageContainer>
    );
  }

  const assetOrLiabAccs = accounts.filter((a) => a.category === "ASSET" || a.category === "LIABILITY");
  const assetAccs = accounts.filter((a) => a.category === "ASSET");

  return (
    <PageContainer
      title={`${asset.assetCode} — ${asset.name}`}
      description={`${asset.depreciationMethod.replaceAll("_", " ")} • ${asset.usefulLifeMonths} months • Acquired ${asset.acquisitionDate}`}
      actions={
        <div className="flex items-center gap-2">
          <Link href="/fixed-assets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>
          <StatusBadge status={asset.status === "ACTIVE" ? "posted" : asset.status === "DRAFT" ? "draft" : "voided"} />
          {(asset.status === "ACTIVE" || asset.status === "FULLY_DEPRECIATED") && (
            <Button variant="danger" size="sm" onClick={() => setShowDispose((v) => !v)}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Dispose / Write Off
            </Button>
          )}
        </div>
      }
    >
      <div className="mb-5 grid gap-4 md:grid-cols-4">
        <Card><CardHeader className="pb-1"><CardDescription>Capitalized Cost</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(asset.capitalizedCost)} currency={asset.currencyCode} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>Residual Value</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(asset.residualValue)} currency={asset.currencyCode} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>Accumulated Depreciation</CardDescription></CardHeader><CardContent className="font-semibold"><MoneyDisplay amount={Number(asset.accumulatedDepreciation)} currency={asset.currencyCode} /></CardContent></Card>
        <Card><CardHeader className="pb-1"><CardDescription>Net Book Value</CardDescription></CardHeader><CardContent className="font-semibold text-[var(--accent-primary)]"><MoneyDisplay amount={Number(asset.netBookValue)} currency={asset.currencyCode} /></CardContent></Card>
      </div>

      {asset.status === "DRAFT" && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Capitalize Draft Asset (Direct Acquisition)</CardTitle>
            <CardDescription>Posts Dr Fixed Asset Account / Cr Cash-Bank or AP through AccountingPostingService.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div className="min-w-[260px] flex-1">
              <Select
                label="Funding Account (Cash/Bank or AP)"
                value={creditAccountId}
                onChange={(e) => setCreditAccountId(e.target.value)}
                options={[{ value: "", label: "Select account..." }, ...assetOrLiabAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]}
              />
            </div>
            <Button size="sm" onClick={handleCapitalize} disabled={!creditAccountId}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Capitalize &amp; Post to GL
            </Button>
          </CardContent>
        </Card>
      )}

      {showDispose && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Dispose / Write Off Asset</CardTitle>
            <CardDescription>Derecognizes asset cost and accumulated depreciation and posts exact Gain/Loss to GL.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleDispose} className="grid gap-4 md:grid-cols-3">
              <TextInput label="Disposal Proceeds" required value={proceeds} onChange={(e) => setProceeds(e.target.value)} />
              <Select
                label="Proceeds Account (if proceeds > 0)"
                value={proceedsAccountId}
                onChange={(e) => setProceedsAccountId(e.target.value)}
                options={[{ value: "", label: "Select Cash/Bank/Receivable..." }, ...assetAccs.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]}
              />
              <TextInput label="Disposal Reason" required value={disposalReason} onChange={(e) => setDisposalReason(e.target.value)} placeholder="Sold or retired" />
              <div className="flex items-end gap-2 md:col-span-3">
                <Button type="submit" variant="danger" size="sm">Confirm Disposal &amp; Post</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowDispose(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Depreciation Schedule ({asset.schedule.length} periods)</CardTitle>
          <CardDescription>Deterministic schedule generated using exact decimal.js arithmetic with residual-value floor protection.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left uppercase text-[var(--text-secondary)]">
                  <th className="py-2">Period</th>
                  <th className="py-2 text-right">Opening NBV</th>
                  <th className="py-2 text-right">Depreciation</th>
                  <th className="py-2 text-right">Acc. Depr.</th>
                  <th className="py-2 text-right">Closing NBV</th>
                </tr>
              </thead>
              <tbody>
                {asset.schedule.slice(0, 60).map((row) => (
                  <tr key={row.periodKey} className="border-b border-[var(--border-subtle)]/50">
                    <td className="py-1.5 font-mono">{row.periodKey}</td>
                    <td className="py-1.5 text-right"><MoneyDisplay amount={Number(row.openingCarryingAmount)} currency={asset.currencyCode} /></td>
                    <td className="py-1.5 text-right"><MoneyDisplay amount={Number(row.depreciationExpense)} currency={asset.currencyCode} /></td>
                    <td className="py-1.5 text-right"><MoneyDisplay amount={Number(row.accumulatedDepreciation)} currency={asset.currencyCode} /></td>
                    <td className="py-1.5 text-right font-medium"><MoneyDisplay amount={Number(row.closingCarryingAmount)} currency={asset.currencyCode} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
