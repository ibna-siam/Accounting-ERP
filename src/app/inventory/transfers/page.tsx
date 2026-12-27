"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface TransferRow {
  id: string;
  transferNumber: string;
  quantity: string;
  transferDate: string;
  status: string;
  totalValue: string;
}

interface CountRow {
  id: string;
  countNumber: string;
  countDate: string;
  status: string;
  totalVarianceValue: string;
}

export default function InventoryTransfersAndCountsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [items, setItems] = React.useState<Array<{ id: string; sku: string; name: string }>>([]);
  const [warehouses, setWarehouses] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [transfers, setTransfers] = React.useState<TransferRow[]>([]);
  const [counts, setCounts] = React.useState<CountRow[]>([]);

  const [itemId, setItemId] = React.useState("");
  const [sourceWarehouseId, setSourceWarehouseId] = React.useState("");
  const [destinationWarehouseId, setDestinationWarehouseId] = React.useState("");
  const [quantity, setQuantity] = React.useState("1");
  const [transferDate, setTransferDate] = React.useState(new Date().toISOString().slice(0, 10));

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [tRes, cRes, iRes, wRes] = await Promise.all([
      fetch(`/api/inventory/transfers?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/inventory/counts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/inventory/items?organizationId=${orgId}&companyId=${compId}&itemType=INVENTORY`),
      fetch(`/api/inventory/master?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (tRes.ok) setTransfers((await tRes.json()).transfers ?? []);
    if (cRes.ok) setCounts((await cRes.json()).counts ?? []);
    if (iRes.ok) {
      const list = (await iRes.json()).items ?? [];
      setItems(list);
      if (list[0] && !itemId) setItemId(list[0].id);
    }
    if (wRes.ok) {
      const whs = (await wRes.json()).warehouses ?? [];
      setWarehouses(whs);
      if (whs[0] && !sourceWarehouseId) setSourceWarehouseId(whs[0].id);
      if (whs[1] && !destinationWarehouseId) setDestinationWarehouseId(whs[1].id);
    }
  }, [itemId, sourceWarehouseId, destinationWarehouseId]);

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

  async function handleInitiateTransfer(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/inventory/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "initiate",
        organizationId,
        companyId,
        sourceWarehouseId,
        destinationWarehouseId,
        itemId,
        quantity,
        transferDate,
        idempotencyKey: `trf-ui-${Date.now()}`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Transfer failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Transfer initiated", description: `${d.transfer.transferNumber} in transit.`, variant: "success" });
    loadData(organizationId, companyId);
  }

  async function handleCompleteTransfer(transferId: string) {
    const res = await fetch("/api/inventory/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "complete", organizationId, companyId, transferId }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Completion failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Transfer received", description: `${d.transfer.transferNumber} completed.`, variant: "success" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Warehouse Transfers & Physical Stock Counts"
      description="Value-preserving internal warehouse transfers and approval-controlled physical stock counts."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Initiate Warehouse Transfer</CardTitle>
            <CardDescription>Preserves exact company valuation with zero artificial profit or COGS</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleInitiateTransfer} className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Item"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                options={items.map((i) => ({ value: i.id, label: `${i.sku} — ${i.name}` }))}
              />
              <TextInput label="Quantity" type="number" step="0.0001" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
              <Select
                label="Source Warehouse"
                value={sourceWarehouseId}
                onChange={(e) => setSourceWarehouseId(e.target.value)}
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
              />
              <Select
                label="Destination Warehouse"
                value={destinationWarehouseId}
                onChange={(e) => setDestinationWarehouseId(e.target.value)}
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
              />
              <TextInput label="Transfer Date" type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} required />
              <div className="flex items-end">
                <Button type="submit" className="w-full">Dispatch Transfer</Button>
              </div>
            </form>

            <div className="space-y-2 pt-2">
              {transfers.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{t.transferNumber}</span> · Qty {t.quantity} ·{" "}
                    <MoneyDisplay amount={Number(t.totalValue)} />
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={t.status === "COMPLETED" ? "posted" : "awaiting_approval"} />
                    {t.status === "IN_TRANSIT" && (
                      <Button size="sm" variant="secondary" onClick={() => handleCompleteTransfer(t.id)}>
                        Receive
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Physical Stock Count Sessions</CardTitle>
            <CardDescription>Draft → Submitted → Approved → Posted adjustments via GL</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!counts.length ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No stock count sessions recorded yet. Create sessions via API or warehouse reconciliation workflow.
              </p>
            ) : (
              counts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{c.countNumber}</span> · {c.countDate}
                  </div>
                  <div className="flex items-center gap-3">
                    <MoneyDisplay amount={Number(c.totalVarianceValue)} />
                    <StatusBadge status={c.status === "POSTED" ? "posted" : "draft"} />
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
