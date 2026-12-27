"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Save } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface OverrideRow {
  id: string;
  periodKey: string;
  sourceType: string;
  requestedAmount: string;
  projectedUtilizationPercent: string;
  reason: string;
  createdAt: string;
}

export default function BudgetControlsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [controlMode, setControlMode] = React.useState<"INFORMATIONAL" | "WARNING" | "CRITICAL" | "BLOCKING">("WARNING");
  const [warningThresholdPercent, setWarningThresholdPercent] = React.useState("80");
  const [criticalThresholdPercent, setCriticalThresholdPercent] = React.useState("95");
  const [overrides, setOverrides] = React.useState<OverrideRow[]>([]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        const cRes = await fetch(`/api/budgets/controls?organizationId=${org.id}&companyId=${comp.id}`);
        if (cRes.ok) {
          const data = await cRes.json();
          if (data.settings) {
            setControlMode(data.settings.controlMode);
            setWarningThresholdPercent(String(Number(data.settings.warningThresholdPercent)));
            setCriticalThresholdPercent(String(Number(data.settings.criticalThresholdPercent)));
          }
          setOverrides(data.overrides ?? []);
        }
      }
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/budgets/controls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        controlMode,
        warningThresholdPercent: Number(warningThresholdPercent),
        criticalThresholdPercent: Number(criticalThresholdPercent),
      }),
    });
    if (res.ok) {
      pushToast({ title: "Budget control policy saved", variant: "success" });
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to update budget controls", variant: "error" });
    }
  }

  return (
    <PageContainer
      title="Budget Controls & Spending Policy"
      description="Configure warning, critical, and blocking spending controls enforced during Supplier Bill posting."
      actions={<Link href="/budgets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>}
    >
      <Card className="mb-5">
        <CardHeader>
          <CardTitle>Company Control Policy</CardTitle>
          <CardDescription>Blocking controls require `budgets.control.override` permission and an audited reason to proceed.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="grid gap-4 md:grid-cols-4">
            <Select
              label="Control Enforcement Mode"
              value={controlMode}
              onChange={(e) => setControlMode(e.target.value as "INFORMATIONAL" | "WARNING" | "CRITICAL" | "BLOCKING")}
              options={[
                { value: "INFORMATIONAL", label: "Informational" },
                { value: "WARNING", label: "Warning" },
                { value: "CRITICAL", label: "Critical Warning" },
                { value: "BLOCKING", label: "Blocking Control" },
              ]}
            />
            <TextInput label="Warning Threshold (%)" type="number" value={warningThresholdPercent} onChange={(e) => setWarningThresholdPercent(e.target.value)} />
            <TextInput label="Critical Threshold (%)" type="number" value={criticalThresholdPercent} onChange={(e) => setCriticalThresholdPercent(e.target.value)} />
            <div className="flex items-end">
              <Button type="submit" size="sm"><Save className="mr-1.5 h-3.5 w-3.5" /> Save Policy</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Authorized Override Audit Log ({overrides.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {overrides.length === 0 ? (
            <p className="py-4 text-xs text-[var(--text-secondary)]">No budget control overrides recorded.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {overrides.map((o) => (
                <div key={o.id} className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 pb-2">
                  <div>
                    <span className="font-mono font-semibold">{o.periodKey}</span> • {o.sourceType} • {o.reason}
                  </div>
                  <span className="font-mono">{Number(o.projectedUtilizationPercent).toFixed(1)}%</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
