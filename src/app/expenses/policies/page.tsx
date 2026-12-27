"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Save } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface PolicyRow {
  id: string;
  code: string;
  name: string;
  maxSingleExpenseAmount: string | null;
  maxClaimTotalAmount: string | null;
  submissionDeadlineDays: number | null;
  mileageRatePerUnit: string | null;
  mileageUnit: string;
  perDiemDailyRate: string | null;
  isActive: boolean;
}

export default function ExpensePoliciesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [policies, setPolicies] = React.useState<PolicyRow[]>([]);
  const [liabilityAccounts, setLiabilityAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [assetAccounts, setAssetAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [defaultLiabilityId, setDefaultLiabilityId] = React.useState("");
  const [defaultAdvanceId, setDefaultAdvanceId] = React.useState("");
  const [financeThreshold, setFinanceThreshold] = React.useState("0");

  const [polCode, setPolCode] = React.useState("");
  const [polName, setPolName] = React.useState("");
  const [maxSingle, setMaxSingle] = React.useState("");
  const [maxClaim, setMaxClaim] = React.useState("");
  const [deadlineDays, setDeadlineDays] = React.useState("30");
  const [mileageRate, setMileageRate] = React.useState("");
  const [mileageUnit, setMileageUnit] = React.useState("KM");
  const [perDiemRate, setPerDiemRate] = React.useState("");

  const loadAll = React.useCallback(async () => {
    if (!tenant) return;
    const [cfgRes, accRes] = await Promise.all([
      fetch(`/api/expenses/configuration?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
      fetch(`/api/accounting/accounts?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
    ]);
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      setPolicies(cfg.policies ?? []);
      setDefaultLiabilityId(cfg.settings?.defaultReimbursementLiabilityAccountId ?? "");
      setDefaultAdvanceId(cfg.settings?.defaultEmployeeAdvanceAccountId ?? "");
      setFinanceThreshold(cfg.settings?.financeReviewThreshold ?? "0");
    }
    if (accRes.ok) {
      const ad = await accRes.json();
      const all = (ad.accounts ?? ad.data ?? []).filter((a: { isPostable?: boolean }) => a.isPostable !== false);
      setLiabilityAccounts(all.filter((a: { category?: string }) => a.category === "LIABILITY"));
      setAssetAccounts(all.filter((a: { category?: string }) => a.category === "ASSET"));
    }
  }, [tenant]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/expenses/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_settings",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        defaultReimbursementLiabilityAccountId: defaultLiabilityId || null,
        defaultEmployeeAdvanceAccountId: defaultAdvanceId || null,
        financeReviewThreshold: financeThreshold,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Settings failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Expense settings saved", variant: "success" });
    loadAll();
  }

  async function createPolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/expenses/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_policy",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        code: polCode,
        name: polName,
        maxSingleExpenseAmount: maxSingle || null,
        maxClaimTotalAmount: maxClaim || null,
        submissionDeadlineDays: deadlineDays ? Number(deadlineDays) : null,
        mileageRatePerUnit: mileageRate || null,
        mileageUnit,
        perDiemDailyRate: perDiemRate || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Policy failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Expense policy created", description: d.policy.code, variant: "success" });
    setPolCode("");
    setPolName("");
    loadAll();
  }

  return (
    <PageContainer
      title="Expense Policies & Accounting Settings"
      description="Configure control accounts, approval thresholds, claim limits, and company-defined mileage & per-diem rates."
      actions={
        <Link href="/expenses">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Overview
          </Button>
        </Link>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Accounting Control Accounts &amp; Workflow Settings</CardTitle>
          <CardDescription>Required before posting expense claims or disbursing employee cash advances</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveSettings} className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Employee Reimbursement Liability (LIABILITY)"
              value={defaultLiabilityId}
              onChange={(e) => setDefaultLiabilityId(e.target.value)}
              options={[
                { value: "", label: "Select account..." },
                ...liabilityAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
              ]}
            />
            <Select
              label="Employee Advance Asset (ASSET)"
              value={defaultAdvanceId}
              onChange={(e) => setDefaultAdvanceId(e.target.value)}
              options={[
                { value: "", label: "Select account..." },
                ...assetAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
              ]}
            />
            <TextInput label="Finance Review Threshold" type="number" step="0.01" value={financeThreshold} onChange={(e) => setFinanceThreshold(e.target.value)} />
            <div className="flex justify-end sm:col-span-3">
              <Button type="submit">
                <Save className="mr-1.5 h-4 w-4" /> Save Settings
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Create Expense Policy</CardTitle>
          <CardDescription>No country-specific statutory limits or rates are hardcoded</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createPolicy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput label="Policy Code" value={polCode} onChange={(e) => setPolCode(e.target.value)} placeholder="STD-POL" required />
            <TextInput label="Policy Name" value={polName} onChange={(e) => setPolName(e.target.value)} placeholder="Standard Travel Policy" required />
            <TextInput label="Max Single Expense" type="number" step="0.01" value={maxSingle} onChange={(e) => setMaxSingle(e.target.value)} />
            <TextInput label="Max Claim Total" type="number" step="0.01" value={maxClaim} onChange={(e) => setMaxClaim(e.target.value)} />
            <TextInput label="Submission Deadline (Days)" type="number" value={deadlineDays} onChange={(e) => setDeadlineDays(e.target.value)} />
            <TextInput label="Mileage Rate / Unit" type="number" step="0.0001" value={mileageRate} onChange={(e) => setMileageRate(e.target.value)} />
            <Select
              label="Mileage Unit"
              value={mileageUnit}
              onChange={(e) => setMileageUnit(e.target.value)}
              options={[
                { value: "KM", label: "Kilometers (KM)" },
                { value: "MILE", label: "Miles" },
              ]}
            />
            <TextInput label="Per-Diem Daily Rate" type="number" step="0.01" value={perDiemRate} onChange={(e) => setPerDiemRate(e.target.value)} />
            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create Policy
              </Button>
            </div>
          </form>
          <div className="mt-4 space-y-2">
            {policies.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                <div>
                  <span className="font-mono font-semibold">{p.code}</span> — {p.name}
                  {p.mileageRatePerUnit ? ` · Mileage: ${p.mileageRatePerUnit}/${p.mileageUnit}` : ""}
                  {p.perDiemDailyRate ? ` · Per-Diem: ${p.perDiemDailyRate}/day` : ""}
                </div>
                <StatusBadge status={p.isActive ? "posted" : "draft"} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
