"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface WhtCodeRow {
  id: string;
  code: string;
  name: string;
  category: string;
  ratePercent: string;
  effectiveFrom: string;
  isActive: boolean;
}

interface WhtTxRow {
  transaction: {
    id: string;
    direction: string;
    certificateNumber: string | null;
    transactionDate: string;
    grossAmount: string;
    withheldAmount: string;
    status: string;
  };
  whtCode: string;
  contactName: string;
}

export default function WithholdingTaxPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [whtCodes, setWhtCodes] = React.useState<WhtCodeRow[]>([]);
  const [whtTxs, setWhtTxs] = React.useState<WhtTxRow[]>([]);
  const [contactsList, setContactsList] = React.useState<Array<{ id: string; displayName: string }>>([]);
  const [accountsList, setAccountsList] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [code, setCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("SUPPLIER_PAYMENT");
  const [ratePercent, setRatePercent] = React.useState("5");
  const [effectiveFrom, setEffectiveFrom] = React.useState(new Date().toISOString().slice(0, 10));
  const [payableAccountId, setPayableAccountId] = React.useState("");
  const [receivableAccountId, setReceivableAccountId] = React.useState("");

  const [whtCodeId, setWhtCodeId] = React.useState("");
  const [direction, setDirection] = React.useState("PAYABLE");
  const [contactId, setContactId] = React.useState("");
  const [offsetAccountId, setOffsetAccountId] = React.useState("");
  const [certificateNumber, setCertificateNumber] = React.useState("");
  const [transactionDate, setTransactionDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [grossAmount, setGrossAmount] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [cfgRes, txRes, cRes, accRes] = await Promise.all([
      fetch(`/api/tax/configuration?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/tax/withholding?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (cfgRes.ok) {
      const d = await cfgRes.json();
      const wc: WhtCodeRow[] = d.withholdingCodes ?? [];
      setWhtCodes(wc);
      if (wc[0] && !whtCodeId) setWhtCodeId(wc[0].id);
    }
    if (txRes.ok) setWhtTxs((await txRes.json()).transactions ?? []);
    if (cRes.ok) {
      const cl = (await cRes.json()).contacts ?? [];
      setContactsList(cl);
      if (cl[0] && !contactId) setContactId(cl[0].id);
    }
    if (accRes.ok) {
      const ad = await accRes.json();
      const al = (ad.accounts ?? ad.data ?? []).filter((a: { isPostable?: boolean }) => a.isPostable !== false);
      setAccountsList(al);
      if (al[0] && !payableAccountId) setPayableAccountId(al[0].id);
      if (al[0] && !receivableAccountId) setReceivableAccountId(al[0].id);
      if (al[1] && !offsetAccountId) setOffsetAccountId(al[1].id);
    }
  }, [whtCodeId, contactId, payableAccountId, receivableAccountId, offsetAccountId]);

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

  async function handleCreateWhtCode(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/tax/configuration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_wht_code",
        organizationId,
        companyId,
        code,
        name,
        category,
        ratePercent,
        effectiveFrom,
        payableAccountId: payableAccountId || null,
        receivableAccountId: receivableAccountId || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "WHT code failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Withholding code created", description: d.withholdingCode.code, variant: "success" });
    setCode("");
    setName("");
    loadData(organizationId, companyId);
  }

  async function handleRecordWht(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !whtCodeId || !contactId || !offsetAccountId) return;
    const res = await fetch("/api/tax/withholding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        whtCodeId,
        direction,
        contactId,
        offsetAccountId,
        certificateNumber: certificateNumber || null,
        transactionDate,
        grossAmount,
        idempotencyKey: `wht-${Date.now()}`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Withholding deduction failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Withholding recorded & posted to GL", variant: "success" });
    setGrossAmount("");
    setCertificateNumber("");
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Withholding Tax (WHT) Management"
      description="Configure withholding tax codes and record supplier WHT deductions and customer WHT certificates with balanced GL posting."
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
          <CardTitle className="text-base">Configure Withholding Tax Code</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateWhtCode} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextInput label="WHT Code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="WHT-SVC-5" required />
            <TextInput label="Description" value={name} onChange={(e) => setName(e.target.value)} placeholder="Professional Services 5%" required />
            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={[
                { value: "SUPPLIER_PAYMENT", label: "Supplier Payment WHT" },
                { value: "CUSTOMER_RECEIPT", label: "Customer Receipt WHT" },
                { value: "PROFESSIONAL_SERVICE", label: "Professional Services" },
                { value: "CONTRACTUAL", label: "Contractual Supply" },
                { value: "OTHER", label: "Other" },
              ]}
            />
            <TextInput label="WHT Rate %" type="number" step="0.01" value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} required />
            <TextInput label="Effective From" type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} required />
            <Select
              label="WHT Payable GL Account"
              value={payableAccountId}
              onChange={(e) => setPayableAccountId(e.target.value)}
              options={accountsList.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <Select
              label="WHT Receivable GL Account"
              value={receivableAccountId}
              onChange={(e) => setReceivableAccountId(e.target.value)}
              options={accountsList.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <div className="flex items-end justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create WHT Code
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Record Withholding Tax Deduction / Certificate</CardTitle>
          <CardDescription>Deterministically computes withheld tax and posts balanced journal entry via AccountingPostingService</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRecordWht} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="WHT Code"
              value={whtCodeId}
              onChange={(e) => setWhtCodeId(e.target.value)}
              options={whtCodes.map((w) => ({ value: w.id, label: `${w.code} (${Number(w.ratePercent).toFixed(2)}%)` }))}
            />
            <Select
              label="Direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              options={[
                { value: "PAYABLE", label: "Supplier WHT Payable" },
                { value: "RECEIVABLE", label: "Customer WHT Receivable" },
              ]}
            />
            <Select
              label="Supplier / Customer"
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
              options={contactsList.map((c) => ({ value: c.id, label: c.displayName }))}
            />
            <Select
              label="Offset AP/AR/Cash Account"
              value={offsetAccountId}
              onChange={(e) => setOffsetAccountId(e.target.value)}
              options={accountsList.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
            />
            <TextInput label="Certificate Number" value={certificateNumber} onChange={(e) => setCertificateNumber(e.target.value)} placeholder="CERT-2026-001" />
            <TextInput label="Transaction Date" type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} required />
            <TextInput label="Gross Payment Amount" type="number" step="0.0001" value={grossAmount} onChange={(e) => setGrossAmount(e.target.value)} required />
            <div className="flex items-end justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Post WHT Deduction
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Withholding Tax Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!whtTxs.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No withholding tax deductions recorded yet.</p>
          ) : (
            whtTxs.map(({ transaction: t, whtCode, contactName }) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-semibold">{whtCode}</span> — {contactName} · {t.direction} ·{" "}
                  {t.transactionDate}
                  {t.certificateNumber ? ` · Cert: ${t.certificateNumber}` : ""}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Gross: <MoneyDisplay amount={Number(t.grossAmount)} />
                  </span>
                  <span className="font-semibold">
                    Withheld: <MoneyDisplay amount={Number(t.withheldAmount)} />
                  </span>
                  <StatusBadge status={t.status === "SETTLED" ? "paid" : "posted"} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
