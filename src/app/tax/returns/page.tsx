"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, FileDown, Lock, Plus, RotateCcw } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface JurisdictionRow {
  id: string;
  code: string;
  name: string;
}

interface TaxPeriodRow {
  id: string;
  jurisdictionId: string;
  periodKey: string;
  frequency: string;
  startDate: string;
  endDate: string;
  filingDueDate: string;
  status: string;
}

interface VatReturnRow {
  id: string;
  returnNumber: string;
  status: string;
  standardRatedSales: string;
  zeroRatedSales: string;
  exemptSales: string;
  outputTaxAmount: string;
  standardRatedPurchases: string;
  recoverableInputTax: string;
  nonRecoverableInputTax: string;
  adjustmentsAmount: string;
  netTaxPayable: string;
  netTaxRecoverable: string;
}

export default function TaxPeriodsAndReturnsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [jurisdictions, setJurisdictions] = React.useState<JurisdictionRow[]>([]);
  const [periods, setPeriods] = React.useState<TaxPeriodRow[]>([]);
  const [returnsList, setReturnsList] = React.useState<VatReturnRow[]>([]);

  const [jurisdictionId, setJurisdictionId] = React.useState("");
  const [periodKey, setPeriodKey] = React.useState("2026-Q4");
  const [frequency, setFrequency] = React.useState("QUARTERLY");
  const [startDate, setStartDate] = React.useState("2026-10-01");
  const [endDate, setEndDate] = React.useState("2026-12-31");
  const [filingDueDate, setFilingDueDate] = React.useState("2027-01-31");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [cfgRes, pRes, rRes] = await Promise.all([
      fetch(`/api/tax/configuration?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/tax/periods?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/tax/returns?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (cfgRes.ok) {
      const jl: JurisdictionRow[] = (await cfgRes.json()).jurisdictions ?? [];
      setJurisdictions(jl);
      if (jl[0] && !jurisdictionId) setJurisdictionId(jl[0].id);
    }
    if (pRes.ok) setPeriods((await pRes.json()).periods ?? []);
    if (rRes.ok) setReturnsList((await rRes.json()).returns ?? []);
  }, [jurisdictionId]);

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

  async function handleCreatePeriod(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !jurisdictionId) return;
    const res = await fetch("/api/tax/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_period",
        organizationId,
        companyId,
        jurisdictionId,
        periodKey,
        frequency,
        startDate,
        endDate,
        filingDueDate,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Period creation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax period opened", description: d.period.periodKey, variant: "success" });
    loadData(organizationId, companyId);
  }

  async function handlePrepareDraft(taxPeriodId: string) {
    const res = await fetch("/api/tax/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "prepare",
        organizationId,
        companyId,
        taxPeriodId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Return preparation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Draft VAT/GST return prepared", description: d.taxReturn.returnNumber, variant: "success" });
    loadData(organizationId, companyId);
  }

  async function handleReturnTransition(returnId: string, action: "review" | "approve" | "finalize") {
    const res = await fetch("/api/tax/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId,
        companyId,
        returnId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `Return ${action} failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `Return ${d.taxReturn.status}`, description: d.taxReturn.returnNumber, variant: "success" });
    loadData(organizationId, companyId);
  }

  async function handleReopenPeriod(periodId: string) {
    const res = await fetch("/api/tax/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reopen_period",
        organizationId,
        companyId,
        periodId,
        reason: "Authorized tax revision reopening",
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Reopen failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax period reopened", variant: "info" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Tax Periods & VAT / GST Return Preparation"
      description="Define tax reporting periods, prepare box-level VAT/GST return drafts, enforce review/approval controls, and export PDF summaries."
      actions={
        <Link href="/tax">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Tax Control
          </Button>
        </Link>
      }
    >
      <div className="mb-6 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Internal Compliance Preparation Snapshot:</strong> Finalizing a VAT/GST return locks the internal tax period snapshot and prevents duplicate returns, but does <em>not</em> electronically transmit filings to external government tax portals.
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Tax Reporting Period</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreatePeriod} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Select
              label="Jurisdiction"
              value={jurisdictionId}
              onChange={(e) => setJurisdictionId(e.target.value)}
              options={jurisdictions.map((j) => ({ value: j.id, label: `${j.code} — ${j.name}` }))}
            />
            <TextInput label="Period Key" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} required />
            <Select
              label="Frequency"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              options={[
                { value: "MONTHLY", label: "Monthly" },
                { value: "QUARTERLY", label: "Quarterly" },
                { value: "ANNUAL", label: "Annual" },
                { value: "CUSTOM", label: "Custom" },
              ]}
            />
            <TextInput label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <TextInput label="End Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
            <TextInput label="Filing Due" type="date" value={filingDueDate} onChange={(e) => setFilingDueDate(e.target.value)} required />
            <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Open Tax Period
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Tax Periods</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!periods.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No tax periods created yet.</p>
          ) : (
            periods.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{p.periodKey}</span> ({p.frequency}) · {p.startDate} to{" "}
                  {p.endDate} · Due {p.filingDueDate}
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    status={
                      p.status === "FINALIZED"
                        ? "reconciled"
                        : p.status === "IN_PREPARATION"
                          ? "awaiting_approval"
                          : "draft"
                    }
                  />
                  {p.status !== "FINALIZED" ? (
                    <Button size="sm" variant="secondary" onClick={() => handlePrepareDraft(p.id)}>
                      Prepare Return Draft
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => handleReopenPeriod(p.id)}>
                      <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reopen
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Prepared VAT / GST Returns</CardTitle>
          <CardDescription>Box-level output tax, recoverable input tax, adjustments, and net settlement summary</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!returnsList.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No VAT/GST returns prepared yet.</p>
          ) : (
            returnsList.map((r) => (
              <div key={r.id} className="rounded-lg border border-[var(--border-subtle)] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono font-semibold">{r.returnNumber}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={
                        r.status === "FINALIZED"
                          ? "reconciled"
                          : r.status === "APPROVED"
                            ? "posted"
                            : r.status === "UNDER_REVIEW"
                              ? "awaiting_approval"
                              : "draft"
                      }
                    />
                    {r.status === "DRAFT" && (
                      <Button size="sm" variant="secondary" onClick={() => handleReturnTransition(r.id, "review")}>
                        Submit Review
                      </Button>
                    )}
                    {(r.status === "DRAFT" || r.status === "UNDER_REVIEW") && (
                      <Button size="sm" variant="secondary" onClick={() => handleReturnTransition(r.id, "approve")}>
                        Approve
                      </Button>
                    )}
                    {r.status === "APPROVED" && (
                      <Button size="sm" onClick={() => handleReturnTransition(r.id, "finalize")}>
                        <Lock className="mr-1 h-3.5 w-3.5" /> Finalize Snapshot
                      </Button>
                    )}
                    <a
                      href={`/api/tax/reports?organizationId=${organizationId}&companyId=${companyId}&format=pdf&returnId=${r.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Button size="sm" variant="ghost">
                        <FileDown className="h-4 w-4" />
                      </Button>
                    </a>
                  </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)]">Std Sales:</span>{" "}
                    <MoneyDisplay amount={Number(r.standardRatedSales)} />
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">Output Tax:</span>{" "}
                    <MoneyDisplay amount={Number(r.outputTaxAmount)} />
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">Recov Input:</span>{" "}
                    <MoneyDisplay amount={Number(r.recoverableInputTax)} />
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">Adjustments:</span>{" "}
                    <MoneyDisplay amount={Number(r.adjustmentsAmount)} />
                  </div>
                  <div className="font-semibold">
                    <span className="text-[var(--text-secondary)]">Net Payable:</span>{" "}
                    <MoneyDisplay amount={Number(r.netTaxPayable)} />
                  </div>
                  <div className="font-semibold">
                    <span className="text-[var(--text-secondary)]">Net Refundable:</span>{" "}
                    <MoneyDisplay amount={Number(r.netTaxRecoverable)} />
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
