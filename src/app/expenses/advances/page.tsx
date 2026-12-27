"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Check, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { claimStatusBadge, newIdempotencyKey, useExpenseTenant } from "@/components/expenses/expense-client";

interface AdvanceRow {
  advance: {
    id: string;
    advanceNumber: string;
    requestDate: string;
    expectedSettlementDate: string | null;
    businessPurpose: string;
    requestedAmount: string;
    approvedAmount: string;
    disbursedAmount: string;
    settledAmount: string;
    returnedAmount: string;
    outstandingBalance: string;
    status: string;
  };
  employeeName: string;
  employeeNumber: string;
}

export default function EmployeeAdvancesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [advances, setAdvances] = React.useState<AdvanceRow[]>([]);
  const [profiles, setProfiles] = React.useState<Array<{ id: string; employeeNumber: string; displayName: string }>>([]);
  const [cashAccounts, setCashAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [employeeProfileId, setEmployeeProfileId] = React.useState("");
  const [requestDate, setRequestDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [expectedSettlementDate, setExpectedSettlementDate] = React.useState("");
  const [businessPurpose, setBusinessPurpose] = React.useState("");
  const [requestedAmount, setRequestedAmount] = React.useState("");
  const [cashBankAccountId, setCashBankAccountId] = React.useState("");

  const loadAll = React.useCallback(async () => {
    if (!tenant) return;
    const [advRes, cfgRes, accRes] = await Promise.all([
      fetch(`/api/expenses/advances?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
      fetch(`/api/expenses/configuration?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
      fetch(`/api/accounting/accounts?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
    ]);
    if (advRes.ok) setAdvances((await advRes.json()).advances ?? []);
    if (cfgRes.ok) {
      const pl = (await cfgRes.json()).profiles ?? [];
      setProfiles(pl);
      if (pl[0] && !employeeProfileId) setEmployeeProfileId(pl[0].id);
    }
    if (accRes.ok) {
      const ad = await accRes.json();
      const assets = (ad.accounts ?? ad.data ?? []).filter(
        (a: { category?: string; isPostable?: boolean }) =>
          a.category === "ASSET" && a.isPostable !== false
      );
      setCashAccounts(assets);
      if (assets[0] && !cashBankAccountId) setCashBankAccountId(assets[0].id);
    }
  }, [tenant, employeeProfileId, cashBankAccountId]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function requestAdvance(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/expenses/advances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "request",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        employeeProfileId: employeeProfileId || null,
        requestDate,
        expectedSettlementDate: expectedSettlementDate || null,
        businessPurpose,
        requestedAmount,
        submitImmediately: true,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Advance request failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Advance requested", description: d.advance.advanceNumber, variant: "success" });
    setBusinessPurpose("");
    setRequestedAmount("");
    loadAll();
  }

  async function act(payload: Record<string, unknown>, label: string) {
    if (!tenant) return;
    const res = await fetch("/api/expenses/advances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        ...payload,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Advance action failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: label, variant: "success" });
    loadAll();
  }

  return (
    <PageContainer
      title="Employee Cash Advances"
      description="Cash advances post as balance-sheet Employee Advance assets (Dr Advance / Cr Cash-Bank), never as expenses prior to settlement."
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
          <CardTitle className="text-base">Request Employee Cash Advance</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={requestAdvance} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Select
              label="Employee"
              value={employeeProfileId}
              onChange={(e) => setEmployeeProfileId(e.target.value)}
              options={profiles.map((p) => ({ value: p.id, label: `${p.employeeNumber} — ${p.displayName}` }))}
            />
            <TextInput label="Request Date" type="date" value={requestDate} onChange={(e) => setRequestDate(e.target.value)} required />
            <TextInput label="Expected Settlement" type="date" value={expectedSettlementDate} onChange={(e) => setExpectedSettlementDate(e.target.value)} />
            <TextInput label="Purpose" value={businessPurpose} onChange={(e) => setBusinessPurpose(e.target.value)} required />
            <TextInput label="Amount" type="number" step="0.01" value={requestedAmount} onChange={(e) => setRequestedAmount(e.target.value)} required />
            <div className="flex justify-end sm:col-span-2 lg:col-span-5">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Submit Advance Request
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Advance Register</CardTitle>
            <CardDescription>Approve, disburse, and track outstanding employee advance balances</CardDescription>
          </div>
          <div className="w-64">
            <Select
              label="Disbursement Cash/Bank Account"
              value={cashBankAccountId}
              onChange={(e) => setCashBankAccountId(e.target.value)}
              options={cashAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {!advances.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No employee advances recorded yet.</p>
          ) : (
            advances.map(({ advance: a, employeeName, employeeNumber }) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                <div>
                  <span className="font-mono font-semibold">{a.advanceNumber}</span> — {employeeName} ({employeeNumber}) · {a.businessPurpose} · {a.requestDate}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Out: <MoneyDisplay amount={Number(a.outstandingBalance)} />
                  </span>
                  <StatusBadge status={claimStatusBadge(a.status)} />
                  {a.status === "SUBMITTED" && (
                    <Button size="sm" variant="secondary" onClick={() => act({ action: "approve", advanceId: a.id }, "Advance approved")}>
                      <Check className="mr-1 h-3.5 w-3.5" /> Approve
                    </Button>
                  )}
                  {a.status === "APPROVED" && cashBankAccountId && (
                    <Button
                      size="sm"
                      onClick={() =>
                        act(
                          {
                            action: "disburse",
                            advanceId: a.id,
                            cashBankAccountId,
                            disbursementDate: new Date().toISOString().slice(0, 10),
                            idempotencyKey: newIdempotencyKey("adv-disb"),
                          },
                          "Advance disbursed to GL"
                        )
                      }
                    >
                      Disburse
                    </Button>
                  )}
                  {(a.status === "DISBURSED" || a.status === "PARTIALLY_SETTLED") && cashBankAccountId && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        act(
                          {
                            action: "settle",
                            advanceId: a.id,
                            settlementType: "CASH_RETURN",
                            cashBankAccountId,
                            settlementDate: new Date().toISOString().slice(0, 10),
                            amount: a.outstandingBalance,
                            notes: "Unused advance returned",
                            idempotencyKey: newIdempotencyKey("adv-ret"),
                          },
                          "Cash return recorded"
                        )
                      }
                    >
                      Return Cash
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
