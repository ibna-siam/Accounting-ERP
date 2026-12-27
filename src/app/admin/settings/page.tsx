"use client";

import * as React from "react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateInput, FormSection, RadioGroup, TextInput } from "@/components/ui/form-controls";
import { ThemeMode, useUiStore } from "@/lib/stores/ui-store";

interface PeriodRow {
  id: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  status: string;
}

export default function SettingsPage() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [generalLockDate, setGeneralLockDate] = React.useState("");
  const [adminLockDate, setAdminLockDate] = React.useState("");
  const [fiscalYearStartMonth, setFiscalYearStartMonth] = React.useState("1");
  const [periods, setPeriods] = React.useState<PeriodRow[]>([]);

  const loadPeriods = React.useCallback(async (orgId: string, compId: string) => {
    const res = await fetch(`/api/accounting/periods?organizationId=${orgId}&companyId=${compId}`);
    if (res.ok) {
      const d = await res.json();
      setGeneralLockDate(d.settings?.generalLockDate ?? "");
      setAdminLockDate(d.settings?.adminLockDate ?? "");
      setFiscalYearStartMonth(String(d.settings?.fiscalYearStartMonth ?? 1));
      setPeriods(d.periods ?? []);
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
          loadPeriods(org.id, comp.id);
        }
      }
    });
  }, [loadPeriods]);

  const saveLockDates = async () => {
    const res = await fetch("/api/accounting/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "lock_dates",
        organizationId,
        companyId,
        generalLockDate: generalLockDate || null,
        adminLockDate: adminLockDate || null,
        fiscalYearStartMonth: Number(fiscalYearStartMonth) || 1,
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Unable to save lock dates", description: j.error?.message, variant: "error" });
      return;
    }
    pushToast({ title: "Accounting lock dates updated", variant: "success" });
  };

  const generatePeriods = async () => {
    const res = await fetch("/api/accounting/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "generate", organizationId, companyId, fiscalYear: 2026 }),
    });
    if (res.ok) {
      pushToast({ title: "2026 fiscal periods generated", variant: "success" });
      loadPeriods(organizationId, companyId);
    }
  };

  const togglePeriod = async (p: PeriodRow) => {
    const action = p.status === "OPEN" ? "close" : "reopen";
    const res = await fetch("/api/accounting/periods", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, organizationId, companyId, periodId: p.id }),
    });
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: `Unable to ${action} period`, description: j.error?.message, variant: "error" });
      return;
    }
    pushToast({ title: `Period ${p.name} ${action}d`, variant: "success" });
    loadPeriods(organizationId, companyId);
  };

  return (
    <PageContainer
      title="Workspace & Period Settings"
      description="Configure appearance, fiscal year, accounting periods, and two-tier period lock controls."
    >
      <div className="space-y-5">
        <FormSection
          title="Appearance & Theme"
          description="Executive Financial Precision supports Light, Dark, and System themes persisted across sessions."
        >
          <div className="md:col-span-2">
            <RadioGroup
              label="Color Theme"
              name="theme-mode"
              value={theme}
              onChange={(v) => setTheme(v as ThemeMode)}
              options={[
                { value: "light", label: "Light (Soft Ice-Slate)" },
                { value: "dark", label: "Dark (Indigo-Obsidian)" },
                { value: "system", label: "System Preference" },
              ]}
            />
          </div>
        </FormSection>

        <FormSection
          title="Accounting Period Locks"
          description="Two-tier Lock Dates protect historical General Ledger integrity."
        >
          <DateInput label="General Lock Date (Blocks standard users)" value={generalLockDate} onChange={(e) => setGeneralLockDate(e.target.value)} />
          <DateInput label="Elevated Lock Date (Blocks all users)" value={adminLockDate} onChange={(e) => setAdminLockDate(e.target.value)} />
          <TextInput label="Fiscal Year Start Month (1-12)" type="number" min={1} max={12} value={fiscalYearStartMonth} onChange={(e) => setFiscalYearStartMonth(e.target.value)} />
          <div className="flex items-end justify-end gap-2">
            <Button type="button" variant="secondary" disabled={!companyId} onClick={generatePeriods}>
              Generate 2026 Periods
            </Button>
            <Button type="button" disabled={!companyId} onClick={saveLockDates}>
              Save Lock Dates
            </Button>
          </div>
        </FormSection>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Accounting Periods</CardTitle>
              <CardDescription>Close or reopen monthly periods (elevated permission required to reopen)</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {periods.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No periods loaded. Sign in to a company to manage fiscal periods.</p>
            ) : (
              periods.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[var(--text-primary)] mr-2">{p.name}</span>
                    <span className="tabular-nums text-[var(--text-muted)]">{p.periodStart} → {p.periodEnd}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={p.status === "OPEN" ? "paid" : "draft"} />
                    <Button size="sm" variant="secondary" onClick={() => togglePeriod(p)}>
                      {p.status === "OPEN" ? "Close" : "Reopen"}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
