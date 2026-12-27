"use client";

import * as React from "react";
import { AlertTriangle, Check, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { claimStatusBadge, newIdempotencyKey, useExpenseTenant } from "@/components/expenses/expense-client";

interface PayrollData {
  employees: Array<{ id: string; employeeNumber: string; displayName: string }>;
  runs: Array<{
    id: string;
    runNumber: string;
    periodKey: string;
    totalGross: string;
    totalTaxWithheld: string;
    totalNetPay: string;
    employeeCount: number;
    status: string;
  }>;
  reconciliation: {
    glSalaryPayable: string;
    unpaidFinalizedNetPay: string;
  };
}

export default function PayrollPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [data, setData] = React.useState<PayrollData | null>(null);
  const [empId, setEmpId] = React.useState("");
  const [basicSalary, setBasicSalary] = React.useState("5000");
  const [taxPct, setTaxPct] = React.useState("10");
  const [periodKey, setPeriodKey] = React.useState("2026-12");

  const load = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(`/api/payroll?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`);
    if (res.ok) {
      const d: PayrollData = await res.json();
      setData(d);
      if (d.employees?.[0] && !empId) setEmpId(d.employees[0].id);
    }
  }, [tenant, empId]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function addComp(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || !empId) return;
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_compensation",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        employeeProfileId: empId,
        effectiveFrom: new Date().toISOString().slice(0, 10),
        basicSalary,
        taxWithholdingPercent: taxPct,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Compensation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Employee compensation saved", variant: "success" });
    load();
  }

  async function createRun(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_run",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        periodKey,
        periodStart: `${periodKey}-01`,
        periodEnd: `${periodKey}-28`,
        payDate: `${periodKey}-28`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Payroll run failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Payroll run calculated", description: d.run.runNumber, variant: "success" });
    load();
  }

  async function act(runId: string, action: "approve" | "finalize" | "reverse") {
    if (!tenant) return;
    const res = await fetch("/api/payroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        runId,
        idempotencyKey: newIdempotencyKey(`pr-${action}`),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `Payroll ${action} failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `Payroll run ${d.run.status}`, variant: "success" });
    load();
  }

  return (
    <PageContainer
      title="Payroll & Employee Financial Management"
      description="Reuses Phase 18 employee profiles for effective-dated compensation, payroll calculation, approval, finalization, and GL reconciliation."
    >
      <div className="mb-6 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
        <span>Calculated internal payroll snapshots — configure company-specific GL accounts and statutory rules before finalizing. Does not file electronically with government tax agencies.</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Unpaid Finalized Net Pay</CardDescription>
            <CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.reconciliation.unpaidFinalizedNetPay ?? 0)} /></CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>GL Salary Payable Balance</CardDescription>
            <CardTitle className="text-xl"><MoneyDisplay amount={Number(data?.reconciliation.glSalaryPayable ?? 0)} /></CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Configure Employee Compensation</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={addComp} className="grid gap-3 sm:grid-cols-4">
            <Select
              label="Employee (Phase 18 Profile)"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              options={(data?.employees ?? []).map((e) => ({ value: e.id, label: `${e.employeeNumber} — ${e.displayName}` }))}
            />
            <TextInput label="Basic Salary" type="number" step="0.01" value={basicSalary} onChange={(e) => setBasicSalary(e.target.value)} required />
            <TextInput label="Tax Withholding %" type="number" step="0.01" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} required />
            <div className="flex items-end"><Button type="submit"><Plus className="mr-1.5 h-4 w-4" /> Save Compensation</Button></div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Calculate Payroll Run</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createRun} className="flex flex-wrap items-end gap-3">
            <TextInput label="Period Key (YYYY-MM)" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} required />
            <Button type="submit">Calculate Run</Button>
          </form>
          <div className="mt-4 space-y-2">
            {(data?.runs ?? []).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                <div>
                  <span className="font-mono font-semibold">{r.runNumber}</span> · {r.periodKey} · {r.employeeCount} employee(s)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs">Gross: <MoneyDisplay amount={Number(r.totalGross)} /></span>
                  <span className="font-semibold text-xs">Net: <MoneyDisplay amount={Number(r.totalNetPay)} /></span>
                  <StatusBadge status={claimStatusBadge(r.status)} />
                  {r.status === "CALCULATED" && (
                    <Button size="sm" variant="secondary" onClick={() => act(r.id, "approve")}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Approve
                    </Button>
                  )}
                  {r.status === "APPROVED" && (
                    <Button size="sm" onClick={() => act(r.id, "finalize")}>Finalize &amp; Post GL</Button>
                  )}
                  {r.status === "FINALIZED" && (
                    <Button size="sm" variant="ghost" onClick={() => act(r.id, "reverse")}>Reverse</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
