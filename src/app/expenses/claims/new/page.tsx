"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface LineDraft {
  expenseDate: string;
  categoryId: string;
  lineType: "STANDARD" | "MILEAGE" | "PER_DIEM";
  merchantName: string;
  description: string;
  paymentMethod: "PERSONAL_CARD" | "CASH" | "BANK_TRANSFER" | "OTHER";
  amountBeforeTax: string;
  mileageDistance: string;
  perDiemDays: string;
  taxCodeId: string;
  taxTreatment: "EXCLUSIVE" | "INCLUSIVE" | "EXEMPT";
}

function makeLine(defaultCategoryId = ""): LineDraft {
  return {
    expenseDate: new Date().toISOString().slice(0, 10),
    categoryId: defaultCategoryId,
    lineType: "STANDARD",
    merchantName: "",
    description: "",
    paymentMethod: "PERSONAL_CARD",
    amountBeforeTax: "",
    mileageDistance: "",
    perDiemDays: "",
    taxCodeId: "",
    taxTreatment: "EXCLUSIVE",
  };
}

export default function NewExpenseClaimPage() {
  const router = useRouter();
  const pushToast = useUiStore((s) => s.pushToast);
  const [profiles, setProfiles] = React.useState<Array<{ id: string; employeeNumber: string; displayName: string }>>([]);
  const [categories, setCategories] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [policies, setPolicies] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [taxCodes, setTaxCodes] = React.useState<Array<{ id: string; code: string; name: string; ratePercent: string }>>([]);

  const [employeeProfileId, setEmployeeProfileId] = React.useState("");
  const [policyId, setPolicyId] = React.useState("");
  const [claimDate, setClaimDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [businessPurpose, setBusinessPurpose] = React.useState("");
  const [policyExceptionReason, setPolicyExceptionReason] = React.useState("");
  const [lines, setLines] = React.useState<LineDraft[]>([makeLine()]);
  const [submitting, setSubmitting] = React.useState(false);

  const tenant = useExpenseTenant(async ({ organizationId, companyId }) => {
    const [cfgRes, taxRes] = await Promise.all([
      fetch(`/api/expenses/configuration?organizationId=${organizationId}&companyId=${companyId}`),
      fetch(`/api/tax/configuration?organizationId=${organizationId}&companyId=${companyId}`),
    ]);
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      setProfiles(cfg.profiles ?? []);
      setCategories(cfg.categories ?? []);
      setPolicies(cfg.policies ?? []);
      if (cfg.profiles?.[0]) setEmployeeProfileId(cfg.profiles[0].id);
      if (cfg.policies?.[0]) setPolicyId(cfg.policies[0].id);
      if (cfg.categories?.[0]) {
        setLines([makeLine(cfg.categories[0].id)]);
      }
    }
    if (taxRes.ok) {
      const td = await taxRes.json();
      setTaxCodes(td.codes ?? []);
    }
  });

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: tenant.organizationId,
          companyId: tenant.companyId,
          employeeProfileId: employeeProfileId || null,
          policyId: policyId || null,
          claimDate,
          businessPurpose,
          policyExceptionReason: policyExceptionReason || null,
          lines: lines.map((l) => ({
            expenseDate: l.expenseDate,
            categoryId: l.categoryId,
            lineType: l.lineType,
            merchantName: l.merchantName || null,
            description: l.description,
            paymentMethod: l.paymentMethod,
            amountBeforeTax: l.lineType === "STANDARD" ? l.amountBeforeTax : undefined,
            mileageDistance: l.lineType === "MILEAGE" ? l.mileageDistance : null,
            perDiemDays: l.lineType === "PER_DIEM" ? l.perDiemDays : null,
            taxCodeId: l.taxCodeId || null,
            taxTreatment: l.taxTreatment,
          })),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast({ title: "Claim creation failed", description: d.message ?? "Validation error", variant: "error" });
        return;
      }
      pushToast({ title: "Expense claim draft created", description: d.claim.claimNumber, variant: "success" });
      router.push(`/expenses/claims/${d.claim.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageContainer
      title="New Expense Claim"
      description="Create a draft expense claim with standard, mileage, or per-diem lines and Phase 17 tax code mapping."
      actions={
        <Link href="/expenses/claims">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Claims
          </Button>
        </Link>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Claim Header</CardTitle>
            <CardDescription>Draft claims never affect the General Ledger until approved and posted</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Employee Claimant"
              value={employeeProfileId}
              onChange={(e) => setEmployeeProfileId(e.target.value)}
              options={profiles.map((p) => ({ value: p.id, label: `${p.employeeNumber} — ${p.displayName}` }))}
            />
            <Select
              label="Expense Policy"
              value={policyId}
              onChange={(e) => setPolicyId(e.target.value)}
              options={[
                { value: "", label: "Default Active Policy" },
                ...policies.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
              ]}
            />
            <TextInput label="Claim Date" type="date" value={claimDate} onChange={(e) => setClaimDate(e.target.value)} required />
            <TextInput label="Business Purpose" value={businessPurpose} onChange={(e) => setBusinessPurpose(e.target.value)} placeholder="Client site visit" required />
            <div className="sm:col-span-2 lg:col-span-4">
              <TextInput
                label="Policy Exception Reason (Optional)"
                value={policyExceptionReason}
                onChange={(e) => setPolicyExceptionReason(e.target.value)}
                placeholder="Required if any line exceeds policy or category limits"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Expense Lines</CardTitle>
              <CardDescription>Supports Standard, Mileage (policy rate), and Per-Diem (policy daily rate) calculations</CardDescription>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setLines((prev) => [...prev, makeLine(categories[0]?.id ?? "")])}
            >
              <Plus className="mr-1.5 h-4 w-4" /> Add Line
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {lines.map((line, idx) => (
              <div key={idx} className="rounded-lg border border-[var(--border-subtle)] p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Line #{idx + 1}
                  </span>
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <TextInput label="Expense Date" type="date" value={line.expenseDate} onChange={(e) => updateLine(idx, { expenseDate: e.target.value })} required />
                  <Select
                    label="Category"
                    value={line.categoryId}
                    onChange={(e) => updateLine(idx, { categoryId: e.target.value })}
                    options={categories.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))}
                  />
                  <Select
                    label="Line Type"
                    value={line.lineType}
                    onChange={(e) => updateLine(idx, { lineType: e.target.value as LineDraft["lineType"] })}
                    options={[
                      { value: "STANDARD", label: "Standard Expense" },
                      { value: "MILEAGE", label: "Mileage Claim" },
                      { value: "PER_DIEM", label: "Per Diem" },
                    ]}
                  />
                  <TextInput label="Merchant / Vendor" value={line.merchantName} onChange={(e) => updateLine(idx, { merchantName: e.target.value })} placeholder="Airline / Hotel" />
                  <TextInput label="Description" value={line.description} onChange={(e) => updateLine(idx, { description: e.target.value })} placeholder="Expense detail" required />
                  {line.lineType === "STANDARD" && (
                    <TextInput label="Amount" type="number" step="0.0001" value={line.amountBeforeTax} onChange={(e) => updateLine(idx, { amountBeforeTax: e.target.value })} required />
                  )}
                  {line.lineType === "MILEAGE" && (
                    <TextInput label="Distance (Policy Unit)" type="number" step="0.01" value={line.mileageDistance} onChange={(e) => updateLine(idx, { mileageDistance: e.target.value })} required />
                  )}
                  {line.lineType === "PER_DIEM" && (
                    <TextInput label="Eligible Days" type="number" step="0.5" value={line.perDiemDays} onChange={(e) => updateLine(idx, { perDiemDays: e.target.value })} required />
                  )}
                  <Select
                    label="Tax Code"
                    value={line.taxCodeId}
                    onChange={(e) => updateLine(idx, { taxCodeId: e.target.value })}
                    options={[
                      { value: "", label: "No Tax / Category Default" },
                      ...taxCodes.map((tc) => ({ value: tc.id, label: `${tc.code} (${Number(tc.ratePercent).toFixed(2)}%)` })),
                    ]}
                  />
                  <Select
                    label="Tax Treatment"
                    value={line.taxTreatment}
                    onChange={(e) => updateLine(idx, { taxTreatment: e.target.value as LineDraft["taxTreatment"] })}
                    options={[
                      { value: "EXCLUSIVE", label: "Tax Exclusive" },
                      { value: "INCLUSIVE", label: "Tax Inclusive" },
                      { value: "EXEMPT", label: "Tax Exempt" },
                    ]}
                  />
                </div>
              </div>
            ))}
            <div className="flex justify-end">
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save Expense Claim Draft"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </PageContainer>
  );
}
