"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { claimStatusBadge, newIdempotencyKey, useExpenseTenant } from "@/components/expenses/expense-client";

interface PendingClaim {
  claim: {
    id: string;
    claimNumber: string;
    employeeProfileId: string;
    reimbursableBalance: string;
  };
  employeeName: string;
}

interface ReimbursementRow {
  reimbursement: {
    id: string;
    reimbursementNumber: string;
    paymentDate: string;
    paymentMethod: string;
    totalAmount: string;
    paymentReference: string | null;
    status: string;
  };
  employeeName: string;
  employeeNumber: string;
}

export default function ExpenseReimbursementsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [reimbursements, setReimbursements] = React.useState<ReimbursementRow[]>([]);
  const [pendingClaims, setPendingClaims] = React.useState<PendingClaim[]>([]);
  const [cashAccounts, setCashAccounts] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [selectedClaimId, setSelectedClaimId] = React.useState("");
  const [cashBankAccountId, setCashBankAccountId] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [paymentReference, setPaymentReference] = React.useState("");

  const loadAll = React.useCallback(async () => {
    if (!tenant) return;
    const [rRes, cRes, accRes] = await Promise.all([
      fetch(`/api/expenses/reimbursements?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
      fetch(`/api/expenses/claims?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}&status=REIMBURSEMENT_PENDING`),
      fetch(`/api/accounting/accounts?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`),
    ]);
    if (rRes.ok) setReimbursements((await rRes.json()).reimbursements ?? []);
    if (cRes.ok) {
      const list: PendingClaim[] = (await cRes.json()).claims ?? [];
      setPendingClaims(list);
      if (list[0] && !selectedClaimId) {
        setSelectedClaimId(list[0].claim.id);
        setAmount(list[0].claim.reimbursableBalance);
      }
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
  }, [tenant, selectedClaimId, cashBankAccountId]);

  React.useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function processPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || !selectedClaimId || !cashBankAccountId) return;
    const target = pendingClaims.find((p) => p.claim.id === selectedClaimId);
    if (!target) return;

    const res = await fetch("/api/expenses/reimbursements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "process",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        employeeProfileId: target.claim.employeeProfileId,
        paymentDate,
        paymentMethod: "BANK_TRANSFER",
        cashBankAccountId,
        paymentReference: paymentReference || null,
        allocations: [{ claimId: target.claim.id, amount }],
        idempotencyKey: newIdempotencyKey("reimb"),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Reimbursement failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Reimbursement processed", description: d.reimbursement.reimbursementNumber, variant: "success" });
    setPaymentReference("");
    loadAll();
  }

  async function reversePayment(reimbursementId: string) {
    if (!tenant) return;
    const res = await fetch("/api/expenses/reimbursements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reverse",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        reimbursementId,
        reversalDate: new Date().toISOString().slice(0, 10),
        reason: "Authorized reimbursement reversal",
        idempotencyKey: newIdempotencyKey("reimb-rev"),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Reversal failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Reimbursement reversed", variant: "info" });
    loadAll();
  }

  return (
    <PageContainer
      title="Employee Reimbursements"
      description="Disburse full or partial reimbursements against posted claim balances (Dr Employee Reimbursement Liability / Cr Cash-Bank)."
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
          <CardTitle className="text-base">Process Reimbursement Payment</CardTitle>
          <CardDescription>Row-locked balance checks prevent duplicate or over-reimbursement</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={processPayment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Select
              label="Posted Claim"
              value={selectedClaimId}
              onChange={(e) => {
                setSelectedClaimId(e.target.value);
                const found = pendingClaims.find((p) => p.claim.id === e.target.value);
                if (found) setAmount(found.claim.reimbursableBalance);
              }}
              options={[
                { value: "", label: "Select posted claim..." },
                ...pendingClaims.map((p) => ({
                  value: p.claim.id,
                  label: `${p.claim.claimNumber} — ${p.employeeName} (${Number(p.claim.reimbursableBalance).toFixed(2)})`,
                })),
              ]}
            />
            <Select
              label="Cash / Bank Account"
              value={cashBankAccountId}
              onChange={(e) => setCashBankAccountId(e.target.value)}
              options={cashAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <TextInput label="Payment Date" type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required />
            <TextInput label="Amount" type="number" step="0.0001" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <TextInput label="Bank Reference" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} placeholder="EFT-10023" />
            <div className="flex justify-end sm:col-span-2 lg:col-span-5">
              <Button type="submit" disabled={!pendingClaims.length}>Process Reimbursement</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Reimbursement Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!reimbursements.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No reimbursements processed yet.</p>
          ) : (
            reimbursements.map(({ reimbursement: r, employeeName, employeeNumber }) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm">
                <div>
                  <span className="font-mono font-semibold">{r.reimbursementNumber}</span> — {employeeName} ({employeeNumber}) · {r.paymentDate}
                  {r.paymentReference ? ` · Ref: ${r.paymentReference}` : ""}
                </div>
                <div className="flex items-center gap-2">
                  <MoneyDisplay amount={Number(r.totalAmount)} />
                  <StatusBadge status={claimStatusBadge(r.status)} />
                  {r.status === "POSTED" && (
                    <Button size="sm" variant="ghost" onClick={() => reversePayment(r.id)}>
                      <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reverse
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
