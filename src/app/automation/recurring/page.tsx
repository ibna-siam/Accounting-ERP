"use client";

import * as React from "react";
import { Play, Plus } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface AutomationData {
  schedules: Array<{
    id: string;
    name: string;
    transactionType: string;
    frequency: string;
    nextRunDate: string;
    lastRunDate: string | null;
    status: string;
  }>;
  logs: Array<{
    id: string;
    runDate: string;
    status: string;
    generatedResourceType: string | null;
  }>;
}

export default function RecurringAutomationPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [data, setData] = React.useState<AutomationData | null>(null);
  const [name, setName] = React.useState("");
  const [transactionType, setTransactionType] = React.useState("INVOICE");
  const [frequency, setFrequency] = React.useState("MONTHLY");
  const [startDate, setStartDate] = React.useState(new Date().toISOString().slice(0, 10));

  const load = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(`/api/recurring?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`);
    if (res.ok) setData(await res.json());
  }, [tenant]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function createSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_schedule",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        name,
        transactionType,
        frequency,
        startDate,
      }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Schedule error", description: d.message ?? "Error", variant: "error" });
    pushToast({ title: "Recurring schedule created", variant: "success" });
    setName("");
    load();
  }

  async function executeOnce(scheduleId: string) {
    if (!tenant) return;
    const res = await fetch("/api/recurring", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "execute_once",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        scheduleId,
      }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Execution failed", description: d.message ?? "Error", variant: "error" });
    pushToast({
      title: d.skipped ? "Already executed for this date (idempotent)" : "Recurring draft queued",
      variant: "success",
    });
    load();
  }

  return (
    <PageContainer
      title="Recurring Transactions & Automation"
      description="Deterministic, idempotent schedules generating DRAFT transactions without bypassing approval or accounting controls. Zero AI."
    >
      <Card>
        <CardHeader><CardTitle className="text-base">New Recurring Schedule</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createSchedule} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput label="Schedule Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Monthly Retainer" required />
            <Select
              label="Transaction Type"
              value={transactionType}
              onChange={(e) => setTransactionType(e.target.value)}
              options={[
                { value: "INVOICE", label: "Sales Invoice" },
                { value: "SUPPLIER_BILL", label: "Supplier Bill" },
                { value: "EXPENSE_CLAIM", label: "Expense Claim" },
                { value: "JOURNAL_ENTRY", label: "Journal Entry" },
              ]}
            />
            <Select
              label="Frequency"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              options={[
                { value: "DAILY", label: "Daily" },
                { value: "WEEKLY", label: "Weekly" },
                { value: "MONTHLY", label: "Monthly" },
                { value: "QUARTERLY", label: "Quarterly" },
                { value: "YEARLY", label: "Yearly" },
              ]}
            />
            <TextInput label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button type="submit"><Plus className="mr-1.5 h-4 w-4" /> Create Schedule</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Active Schedules</CardTitle>
          <CardDescription>Executions use deterministic idempotency keys to prevent duplicates</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {(data?.schedules ?? []).map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3">
              <div>
                <span className="font-semibold">{s.name}</span> · {s.transactionType} · {s.frequency} · Next: {s.nextRunDate}
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={s.status === "ACTIVE" ? "posted" : "draft"} />
                {s.status === "ACTIVE" && (
                  <Button size="sm" variant="secondary" onClick={() => executeOnce(s.id)}>
                    <Play className="mr-1 h-3.5 w-3.5" /> Run Once
                  </Button>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {(data?.logs?.length ?? 0) > 0 && (
        <Card className="mt-6">
          <CardHeader><CardTitle className="text-base">Execution History</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            {data!.logs.map((l) => (
              <div key={l.id} className="flex justify-between rounded border border-[var(--border-subtle)] p-2">
                <span>{l.runDate} · {l.generatedResourceType}</span>
                <span className="font-semibold">{l.status}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
