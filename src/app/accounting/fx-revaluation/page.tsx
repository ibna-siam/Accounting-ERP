"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { useExpenseTenant } from "@/components/expenses/expense-client";

interface CurrencyData {
  currencies: Array<{ id: string; code: string; name: string; symbol: string; isBaseCurrency: boolean }>;
  exchangeRates: Array<{ id: string; fromCurrency: string; toCurrency: string; rateType: string; rate: string; effectiveDate: string }>;
  revaluations: Array<{ id: string; revaluationKey: string; periodEndDate: string; unrealizedGainLoss: string; status: string }>;
}

export default function MultiCurrencyPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const tenant = useExpenseTenant();
  const [data, setData] = React.useState<CurrencyData | null>(null);
  const [code, setCode] = React.useState("EUR");
  const [name, setName] = React.useState("Euro");
  const [fromCurrency, setFromCurrency] = React.useState("EUR");
  const [toCurrency, setToCurrency] = React.useState("USD");
  const [rateType, setRateType] = React.useState("SPOT");
  const [rate, setRate] = React.useState("1.0850");

  const load = React.useCallback(async () => {
    if (!tenant) return;
    const res = await fetch(`/api/currencies?organizationId=${tenant.organizationId}&companyId=${tenant.companyId}`);
    if (res.ok) setData(await res.json());
  }, [tenant]);

  React.useEffect(() => {
    load();
  }, [load]);

  async function addCurrency(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/currencies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_currency", organizationId: tenant.organizationId, companyId: tenant.companyId, code, name }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Currency error", description: d.message ?? "Error", variant: "error" });
    pushToast({ title: "Currency saved", variant: "success" });
    load();
  }

  async function addRate(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;
    const res = await fetch("/api/currencies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_rate",
        organizationId: tenant.organizationId,
        companyId: tenant.companyId,
        fromCurrency,
        toCurrency,
        rateType,
        rate,
        effectiveDate: new Date().toISOString().slice(0, 10),
      }),
    });
    const d = await res.json();
    if (!res.ok) return pushToast({ title: "Exchange rate error", description: d.message ?? "Error", variant: "error" });
    pushToast({ title: "Exchange rate recorded", variant: "success" });
    load();
  }

  return (
    <PageContainer
      title="Multi-Currency & Foreign Exchange"
      description="ISO currencies, effective-dated exchange rates (Spot, Transaction, Closing, Average), and idempotent period-end FX revaluation history."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Add ISO Currency</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={addCurrency} className="grid gap-3 sm:grid-cols-3">
              <TextInput label="ISO Code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={3} required />
              <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
              <div className="flex items-end"><Button type="submit"><Plus className="mr-1 h-4 w-4" /> Add</Button></div>
            </form>
            <div className="mt-4 space-y-1.5 text-sm">
              {(data?.currencies ?? []).map((c) => (
                <div key={c.id} className="flex justify-between rounded border border-[var(--border-subtle)] p-2">
                  <span className="font-mono font-semibold">{c.code}</span>
                  <span>{c.name}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Record Exchange Rate</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={addRate} className="grid gap-3 sm:grid-cols-2">
              <TextInput label="From" value={fromCurrency} onChange={(e) => setFromCurrency(e.target.value)} maxLength={3} required />
              <TextInput label="To" value={toCurrency} onChange={(e) => setToCurrency(e.target.value)} maxLength={3} required />
              <Select
                label="Rate Type"
                value={rateType}
                onChange={(e) => setRateType(e.target.value)}
                options={[
                  { value: "SPOT", label: "Spot" },
                  { value: "TRANSACTION", label: "Transaction" },
                  { value: "CLOSING", label: "Closing" },
                  { value: "AVERAGE", label: "Average" },
                  { value: "CUSTOM", label: "Custom" },
                ]}
              />
              <TextInput label="Rate" type="number" step="0.00000001" value={rate} onChange={(e) => setRate(e.target.value)} required />
              <div className="sm:col-span-2 flex justify-end"><Button type="submit">Save Rate</Button></div>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Exchange Rate History</CardTitle>
          <CardDescription>Preserves historical transaction rates for reproducible FX audit trails</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {(data?.exchangeRates ?? []).map((r) => (
            <div key={r.id} className="flex flex-wrap justify-between rounded border border-[var(--border-subtle)] p-2.5">
              <span className="font-mono font-semibold">{r.fromCurrency}/{r.toCurrency} ({r.rateType})</span>
              <span className="font-mono">{r.rate} · {r.effectiveDate}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      {(data?.revaluations?.length ?? 0) > 0 && (
        <Card className="mt-6">
          <CardHeader><CardTitle className="text-base">Posted FX Revaluations</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {data!.revaluations.map((rv) => (
              <div key={rv.id} className="flex justify-between rounded border border-[var(--border-subtle)] p-2.5">
                <span className="font-mono">{rv.revaluationKey}</span>
                <MoneyDisplay amount={Number(rv.unrealizedGainLoss)} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
