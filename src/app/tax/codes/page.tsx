"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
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
  countryCode: string;
  authorityName: string;
  registrationType: string;
  maskedTaxIdNumber: string | null;
  reportingFrequency: string;
  effectiveFrom: string;
  status: string;
}

interface TaxCodeRow {
  id: string;
  code: string;
  name: string;
  category: string;
  applicability: string;
  defaultTreatment: string;
  ratePercent: string;
  recoverablePercent: string;
  effectiveFrom: string;
  status: string;
}

export default function TaxCodesAndJurisdictionsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [jurisdictions, setJurisdictions] = React.useState<JurisdictionRow[]>([]);
  const [codes, setCodes] = React.useState<TaxCodeRow[]>([]);

  const [jurCode, setJurCode] = React.useState("");
  const [jurName, setJurName] = React.useState("");
  const [countryCode, setCountryCode] = React.useState("US");
  const [authorityName, setAuthorityName] = React.useState("");
  const [registrationType, setRegistrationType] = React.useState("VAT");
  const [taxIdNumber, setTaxIdNumber] = React.useState("");
  const [reportingFrequency, setReportingFrequency] = React.useState("MONTHLY");
  const [jurEffectiveFrom, setJurEffectiveFrom] = React.useState(new Date().toISOString().slice(0, 10));

  const [taxCode, setTaxCode] = React.useState("");
  const [taxName, setTaxName] = React.useState("");
  const [jurisdictionId, setJurisdictionId] = React.useState("");
  const [category, setCategory] = React.useState("STANDARD");
  const [applicability, setApplicability] = React.useState("BOTH");
  const [defaultTreatment, setDefaultTreatment] = React.useState("EXCLUSIVE");
  const [ratePercent, setRatePercent] = React.useState("15");
  const [recoverablePercent, setRecoverablePercent] = React.useState("100");
  const [codeEffectiveFrom, setCodeEffectiveFrom] = React.useState(new Date().toISOString().slice(0, 10));

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const res = await fetch(`/api/tax/configuration?organizationId=${orgId}&companyId=${compId}`);
    if (!res.ok) return;
    const d = await res.json();
    const jList: JurisdictionRow[] = d.jurisdictions ?? [];
    setJurisdictions(jList);
    setCodes(d.codes ?? []);
    if (jList[0] && !jurisdictionId) setJurisdictionId(jList[0].id);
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

  async function handleCreateJurisdiction(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/tax/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_jurisdiction",
        organizationId,
        companyId,
        code: jurCode,
        name: jurName,
        countryCode,
        authorityName,
        registrationType,
        taxIdNumber: taxIdNumber || null,
        reportingFrequency,
        effectiveFrom: jurEffectiveFrom,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Jurisdiction creation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax jurisdiction registered", description: d.jurisdiction.code, variant: "success" });
    setJurCode("");
    setJurName("");
    setTaxIdNumber("");
    loadData(organizationId, companyId);
  }

  async function handleCreateTaxCode(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/tax/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_code",
        organizationId,
        companyId,
        jurisdictionId: jurisdictionId || null,
        code: taxCode,
        name: taxName,
        category,
        applicability,
        defaultTreatment,
        ratePercent: category === "STANDARD" ? ratePercent : "0",
        recoverablePercent,
        effectiveFrom: codeEffectiveFrom,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Tax code creation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Tax code created", description: d.taxCode.code, variant: "success" });
    setTaxCode("");
    setTaxName("");
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Tax Jurisdictions & Centralized Tax Codes"
      description="Configure company-scoped tax registrations with masked tax IDs and effective-dated VAT, GST, Sales Tax, Exempt, and Zero-Rated codes."
      actions={
        <Link href="/tax">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Tax Control
          </Button>
        </Link>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Register Tax Jurisdiction</CardTitle>
          <CardDescription>Supports VAT, GST, Sales Tax, Consumption Tax, and Withholding regimes</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateJurisdiction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput label="Code" value={jurCode} onChange={(e) => setJurCode(e.target.value)} placeholder="UK-VAT" required />
            <TextInput label="Jurisdiction Name" value={jurName} onChange={(e) => setJurName(e.target.value)} placeholder="United Kingdom VAT" required />
            <TextInput label="Country ISO" value={countryCode} onChange={(e) => setCountryCode(e.target.value)} placeholder="GB" required />
            <TextInput label="Tax Authority" value={authorityName} onChange={(e) => setAuthorityName(e.target.value)} placeholder="HMRC / IRS / NBR" required />
            <Select
              label="Registration Type"
              value={registrationType}
              onChange={(e) => setRegistrationType(e.target.value)}
              options={[
                { value: "VAT", label: "VAT" },
                { value: "GST", label: "GST" },
                { value: "SALES_TAX", label: "Sales Tax" },
                { value: "CONSUMPTION_TAX", label: "Consumption Tax" },
                { value: "WITHHOLDING", label: "Withholding Tax" },
                { value: "OTHER", label: "Other" },
              ]}
            />
            <TextInput label="Tax ID / VAT Reg #" value={taxIdNumber} onChange={(e) => setTaxIdNumber(e.target.value)} placeholder="Masked on read" />
            <Select
              label="Reporting Frequency"
              value={reportingFrequency}
              onChange={(e) => setReportingFrequency(e.target.value)}
              options={[
                { value: "MONTHLY", label: "Monthly" },
                { value: "QUARTERLY", label: "Quarterly" },
                { value: "ANNUAL", label: "Annual" },
                { value: "CUSTOM", label: "Custom" },
              ]}
            />
            <TextInput label="Effective From" type="date" value={jurEffectiveFrom} onChange={(e) => setJurEffectiveFrom(e.target.value)} required />
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Register Jurisdiction
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Active Tax Registrations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!jurisdictions.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No tax jurisdictions registered yet.</p>
          ) : (
            jurisdictions.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{j.code}</span> — {j.name} ({j.countryCode}) ·{" "}
                  {j.authorityName}
                  {j.maskedTaxIdNumber ? ` · Tax ID: ${j.maskedTaxIdNumber}` : ""}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded bg-[var(--surface-elevated)] px-2 py-1 font-medium">
                    {j.registrationType} · {j.reportingFrequency}
                  </span>
                  <StatusBadge status={j.status === "ACTIVE" ? "posted" : "draft"} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Create Centralized Tax Code</CardTitle>
          <CardDescription>
            Supports effective dates and recoverable vs non-recoverable input tax percentages without mutating historical documents
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateTaxCode} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput label="Tax Code" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} placeholder="VAT-STD-20" required />
            <TextInput label="Display Name" value={taxName} onChange={(e) => setTaxName(e.target.value)} placeholder="Standard VAT 20%" required />
            <Select
              label="Jurisdiction"
              value={jurisdictionId}
              onChange={(e) => setJurisdictionId(e.target.value)}
              options={[
                { value: "", label: "Unassigned / Company Default" },
                ...jurisdictions.map((j) => ({ value: j.id, label: `${j.code} — ${j.name}` })),
              ]}
            />
            <Select
              label="Tax Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={[
                { value: "STANDARD", label: "Standard Rated" },
                { value: "ZERO_RATED", label: "Zero Rated (0%)" },
                { value: "EXEMPT", label: "Exempt (0%)" },
                { value: "OUT_OF_SCOPE", label: "Out of Scope (0%)" },
              ]}
            />
            <Select
              label="Applicability"
              value={applicability}
              onChange={(e) => setApplicability(e.target.value)}
              options={[
                { value: "BOTH", label: "Sales & Purchases" },
                { value: "SALES", label: "Sales Only" },
                { value: "PURCHASE", label: "Purchases Only" },
              ]}
            />
            <Select
              label="Default Treatment"
              value={defaultTreatment}
              onChange={(e) => setDefaultTreatment(e.target.value)}
              options={[
                { value: "EXCLUSIVE", label: "Tax Exclusive" },
                { value: "INCLUSIVE", label: "Tax Inclusive" },
                { value: "EXEMPT", label: "Tax Exempt" },
              ]}
            />
            <TextInput
              label="Rate %"
              type="number"
              step="0.0001"
              value={category === "STANDARD" ? ratePercent : "0"}
              onChange={(e) => setRatePercent(e.target.value)}
              disabled={category !== "STANDARD"}
              required
            />
            <TextInput
              label="Recoverable Input %"
              type="number"
              step="0.01"
              value={recoverablePercent}
              onChange={(e) => setRecoverablePercent(e.target.value)}
              required
            />
            <TextInput label="Effective From" type="date" value={codeEffectiveFrom} onChange={(e) => setCodeEffectiveFrom(e.target.value)} required />
            <div className="sm:col-span-2 lg:col-span-3 flex items-end justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create Tax Code
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Centralized Tax Code Catalog</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!codes.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No centralized tax codes configured yet.</p>
          ) : (
            codes.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{c.code}</span> — {c.name} ·{" "}
                  <span className="text-xs text-[var(--text-secondary)]">
                    {c.category} · {c.applicability} · {c.defaultTreatment} · Effective {c.effectiveFrom}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs">
                    {Number(c.ratePercent).toFixed(2)}% (Recov: {Number(c.recoverablePercent).toFixed(0)}%)
                  </span>
                  <StatusBadge status={c.status === "ACTIVE" ? "posted" : "draft"} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
