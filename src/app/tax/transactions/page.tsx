"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, FileDown, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface TaxTxRow {
  id: string;
  taxCode: string;
  direction: string;
  taxCategory: string;
  sourceType: string;
  sourceNumber: string;
  reportingDate: string;
  taxableAmount: string;
  taxAmount: string;
  recoverableTaxAmount: string;
  isReversed: boolean;
}

interface TaxAdjRow {
  id: string;
  adjustmentNumber: string;
  adjustmentType: string;
  direction: string;
  adjustmentDate: string;
  taxAmount: string;
  reason: string;
  status: string;
}

export default function TaxTransactionsAndAdjustmentsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [directionFilter, setDirectionFilter] = React.useState("");
  const [transactions, setTransactions] = React.useState<TaxTxRow[]>([]);
  const [adjustments, setAdjustments] = React.useState<TaxAdjRow[]>([]);
  const [accountsList, setAccountsList] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [adjustmentType, setAdjustmentType] = React.useState("CORRECTION");
  const [adjDirection, setAdjDirection] = React.useState("INCREASE_LIABILITY");
  const [adjustmentDate, setAdjustmentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [taxAmount, setTaxAmount] = React.useState("");
  const [taxAccountId, setTaxAccountId] = React.useState("");
  const [offsetAccountId, setOffsetAccountId] = React.useState("");
  const [reason, setReason] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string, dir: string) => {
    const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
    if (dir) qs.set("direction", dir);
    const [txRes, accRes] = await Promise.all([
      fetch(`/api/tax/transactions?${qs.toString()}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (txRes.ok) {
      const d = await txRes.json();
      setTransactions(d.transactions ?? []);
      setAdjustments(d.adjustments ?? []);
    }
    if (accRes.ok) {
      const ad = await accRes.json();
      const list = (ad.accounts ?? ad.data ?? []).filter((a: { isPostable?: boolean }) => a.isPostable !== false);
      setAccountsList(list);
      if (list[0] && !taxAccountId) setTaxAccountId(list[0].id);
      if (list[1] && !offsetAccountId) setOffsetAccountId(list[1].id);
    }
  }, [taxAccountId, offsetAccountId]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadData(org.id, comp.id, directionFilter);
      }
    });
  }, [loadData, directionFilter]);

  async function handleCreateAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !taxAccountId || !offsetAccountId) return;
    const res = await fetch("/api/tax/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_adjustment",
        organizationId,
        companyId,
        adjustmentType,
        direction: adjDirection,
        adjustmentDate,
        taxAmount,
        taxAccountId,
        offsetAccountId,
        reason,
        idempotencyKey: `tadj-${Date.now()}`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Adjustment failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax adjustment submitted", description: d.adjustment.adjustmentNumber, variant: "success" });
    setTaxAmount("");
    setReason("");
    loadData(organizationId, companyId, directionFilter);
  }

  async function handleApproveAdjustment(adjustmentId: string) {
    const res = await fetch("/api/tax/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "approve_adjustment",
        organizationId,
        companyId,
        adjustmentId,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Approval rejected", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax adjustment posted to GL", description: d.adjustment.adjustmentNumber, variant: "success" });
    loadData(organizationId, companyId, directionFilter);
  }

  return (
    <PageContainer
      title="Tax Transaction Register & Controlled Adjustments"
      description="Consolidated posted Output & Input tax transactions across Invoices, Credit Notes, Supplier Bills, and Supplier Credits."
      actions={
        <div className="flex flex-wrap gap-2">
          {organizationId && companyId && (
            <a
              href={`/api/tax/reports?organizationId=${organizationId}&companyId=${companyId}&format=csv`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary" size="sm">
                <FileDown className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            </a>
          )}
          <Link href="/tax">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Tax Control
            </Button>
          </Link>
        </div>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Submit Controlled Tax Adjustment</CardTitle>
          <CardDescription>
            Requires mandatory reason and separation-of-duties approval before posting to the General Ledger
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateAdjustment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Select
              label="Adjustment Type"
              value={adjustmentType}
              onChange={(e) => setAdjustmentType(e.target.value)}
              options={[
                { value: "CORRECTION", label: "Tax Correction" },
                { value: "OUTPUT_TAX", label: "Output Tax Adjustment" },
                { value: "INPUT_TAX", label: "Input Tax Adjustment" },
                { value: "PRIOR_PERIOD", label: "Prior Period Adjustment" },
                { value: "ROUNDING", label: "Statutory Rounding" },
              ]}
            />
            <Select
              label="Liability Impact"
              value={adjDirection}
              onChange={(e) => setAdjDirection(e.target.value)}
              options={[
                { value: "INCREASE_LIABILITY", label: "Increase Net Tax Liability" },
                { value: "DECREASE_LIABILITY", label: "Decrease Net Tax Liability" },
              ]}
            />
            <TextInput label="Adjustment Date" type="date" value={adjustmentDate} onChange={(e) => setAdjustmentDate(e.target.value)} required />
            <Select
              label="Tax Control GL Account"
              value={taxAccountId}
              onChange={(e) => setTaxAccountId(e.target.value)}
              options={accountsList.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <Select
              label="Offset GL Account"
              value={offsetAccountId}
              onChange={(e) => setOffsetAccountId(e.target.value)}
              options={accountsList.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <TextInput label="Tax Amount" type="number" step="0.0001" value={taxAmount} onChange={(e) => setTaxAmount(e.target.value)} required />
            <div className="sm:col-span-2">
              <TextInput label="Mandatory Audit Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Explain statutory basis for adjustment" required />
            </div>
            <div className="flex items-end justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Submit Adjustment
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {adjustments.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Tax Adjustments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {adjustments.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{a.adjustmentNumber}</span> · {a.adjustmentType} ·{" "}
                  {a.direction} · {a.adjustmentDate} — <span className="text-[var(--text-secondary)]">{a.reason}</span>
                </div>
                <div className="flex items-center gap-2">
                  <MoneyDisplay amount={Number(a.taxAmount)} />
                  <StatusBadge status={a.status === "POSTED" ? "posted" : "awaiting_approval"} />
                  {a.status !== "POSTED" && (
                    <Button size="sm" variant="secondary" onClick={() => handleApproveAdjustment(a.id)}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Approve &amp; Post
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Centralized Tax Transaction Register</CardTitle>
            <CardDescription>Authoritative posted tax lines only (Draft and Void documents excluded)</CardDescription>
          </div>
          <div className="w-48">
            <Select
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value)}
              options={[
                { value: "", label: "All Directions" },
                { value: "OUTPUT", label: "Output Tax (Sales)" },
                { value: "INPUT", label: "Input Tax (Purchases)" },
              ]}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {!transactions.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No posted tax transactions recorded yet.</p>
          ) : (
            transactions.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{t.sourceNumber}</span> ({t.sourceType}) ·{" "}
                  <span className="font-mono text-xs">{t.taxCode}</span> · {t.direction} · {t.reportingDate}
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Taxable: <MoneyDisplay amount={Number(t.taxableAmount)} />
                  </span>
                  <span className="font-semibold">
                    Tax: <MoneyDisplay amount={Number(t.taxAmount)} />
                  </span>
                  <StatusBadge status={t.isReversed ? "voided" : "posted"} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
