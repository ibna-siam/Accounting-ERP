"use client";

import * as React from "react";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSection, Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface OrgOption {
  id: string;
  name: string;
}

interface CompanySummary {
  id: string;
  organizationId: string;
  displayName: string;
  legalName: string;
  baseCurrency: string;
}

export default function CompaniesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [orgs, setOrgs] = React.useState<OrgOption[]>([]);
  const [companies, setCompanies] = React.useState<CompanySummary[]>([]);
  const [organizationId, setOrganizationId] = React.useState("");
  const [legalName, setLegalName] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [baseCurrency, setBaseCurrency] = React.useState("USD");
  const [loading, setLoading] = React.useState(false);

  const loadTenants = React.useCallback(async () => {
    const res = await fetch("/api/organizations");
    if (res.ok) {
      const data = await res.json();
      setOrgs(data.organizations ?? []);
      setCompanies(data.companies ?? []);
      if (data.organizations?.[0]?.id) {
        setOrganizationId((prev) => prev || data.organizations[0].id);
      }
    }
  }, []);

  React.useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch("/api/companies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, legalName, displayName, baseCurrency }),
    });
    setLoading(false);
    const json = await res.json();
    if (!res.ok) {
      pushToast({ title: "Unable to create company", description: json.error?.message, variant: "error" });
      return;
    }
    setLegalName("");
    setDisplayName("");
    pushToast({ title: "Company created", description: json.company.displayName, variant: "success" });
    loadTenants();
  };

  const onSwitch = async (comp: CompanySummary) => {
    const res = await fetch("/api/tenants/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: comp.organizationId, companyId: comp.id }),
    });
    if (!res.ok) {
      const j = await res.json();
      pushToast({ title: "Switch denied", description: j.error?.message, variant: "error" });
      return;
    }
    pushToast({ title: `Active company: ${comp.displayName}`, variant: "success" });
  };

  return (
    <PageContainer title="Companies" description="Create and switch legal accounting entities under your organizations.">
      <div className="space-y-5">
        <form onSubmit={onCreate}>
          <FormSection title="Create Company" description="Each company maintains isolated memberships, currency, and future ledger.">
            <Select
              label="Parent Organization"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              options={orgs.length > 0 ? orgs.map((o) => ({ value: o.id, label: o.name })) : [{ value: "", label: "Sign in & create an organization first" }]}
            />
            <Select
              label="Base Currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value)}
              options={[
                { value: "USD", label: "USD — US Dollar" },
                { value: "GBP", label: "GBP — British Pound" },
                { value: "EUR", label: "EUR — Euro" },
                { value: "AUD", label: "AUD — Australian Dollar" },
              ]}
            />
            <TextInput label="Legal Name" required value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="e.g. Acme Trading Ltd." />
            <TextInput label="Display Name" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Meridian US" />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" loading={loading} disabled={!organizationId}>
                Create Company
              </Button>
            </div>
          </FormSection>
        </form>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Accessible Companies</CardTitle>
              <CardDescription>Explicit company memberships only</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {companies.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No companies loaded.</p>
            ) : (
              companies.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{c.displayName}</p>
                    <p className="text-[var(--text-muted)]">{c.legalName} · {c.baseCurrency}</p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => onSwitch(c)}>
                    Set Active
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
