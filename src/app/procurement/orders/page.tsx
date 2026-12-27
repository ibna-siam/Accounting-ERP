"use client";

import * as React from "react";
import { FileDown, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface PoRow {
  po: {
    id: string;
    poNumber: string;
    revisionNumber: number;
    orderDate: string;
    status: string;
    billingStatus: string;
    totalAmount: string;
    openCommitmentAmount: string;
  };
  supplierName: string;
}

export default function PurchaseOrdersPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [orders, setOrders] = React.useState<PoRow[]>([]);
  const [suppliers, setSuppliers] = React.useState<Array<{ id: string; displayName: string }>>([]);

  const [supplierId, setSupplierId] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [quantityOrdered, setQuantityOrdered] = React.useState("1");
  const [unitPrice, setUnitPrice] = React.useState("0");
  const [orderDate, setOrderDate] = React.useState(new Date().toISOString().slice(0, 10));

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [oRes, sRes] = await Promise.all([
      fetch(`/api/procurement/orders?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=SUPPLIER`),
    ]);
    if (oRes.ok) setOrders((await oRes.json()).orders ?? []);
    if (sRes.ok) {
      const list = (await sRes.json()).contacts ?? [];
      setSuppliers(list);
      if (list[0] && !supplierId) setSupplierId(list[0].id);
    }
  }, [supplierId]);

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

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !supplierId) return;
    const res = await fetch("/api/procurement/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        supplierId,
        orderDate,
        lines: [{ description, quantityOrdered, unitCode: "PCS", unitPrice }],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "PO creation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Purchase Order created", description: d.po.poNumber, variant: "success" });
    setDescription("");
    loadData(organizationId, companyId);
  }

  async function handlePoAction(poId: string, action: "submit" | "approve" | "issue") {
    const res = await fetch(`/api/procurement/orders/${poId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, organizationId, companyId }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `PO ${action} failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `PO ${action}ed`, variant: "success" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Purchase Orders"
      description="Create, approve, issue, revise, and download PDF purchase orders with budget commitment tracking."
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New Purchase Order</CardTitle>
          <CardDescription>Atomic PO numbering with separation-of-duties approval workflow</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreatePo} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Select
              label="Supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              options={suppliers.map((s) => ({ value: s.id, label: s.displayName }))}
            />
            <TextInput label="Order Date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
            <TextInput label="Line Description" value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Raw Materials" />
            <TextInput label="Qty" type="number" step="0.0001" value={quantityOrdered} onChange={(e) => setQuantityOrdered(e.target.value)} required />
            <TextInput label="Unit Price" type="number" step="0.0001" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} required />
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                <Plus className="mr-1.5 h-4 w-4" /> Create PO
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Purchase Order Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!orders.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No purchase orders created yet.</p>
          ) : (
            orders.map(({ po, supplierName }) => (
              <div
                key={po.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-medium">
                    {po.poNumber} (Rev {po.revisionNumber})
                  </span>{" "}
                  — {supplierName} · {po.orderDate}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MoneyDisplay amount={Number(po.totalAmount)} />
                  <StatusBadge status={po.status === "ISSUED" || po.status === "RECEIVED" ? "posted" : "draft"} />
                  {po.status === "DRAFT" && (
                    <Button size="sm" variant="secondary" onClick={() => handlePoAction(po.id, "submit")}>
                      Submit PO
                    </Button>
                  )}
                  {po.status === "SUBMITTED" && (
                    <Button size="sm" variant="secondary" onClick={() => handlePoAction(po.id, "approve")}>
                      Approve
                    </Button>
                  )}
                  {po.status === "APPROVED" && (
                    <Button size="sm" onClick={() => handlePoAction(po.id, "issue")}>
                      Issue PO
                    </Button>
                  )}
                  <a
                    href={`/api/procurement/orders/${po.id}/pdf?organizationId=${organizationId}&companyId=${companyId}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="ghost">
                      <FileDown className="h-4 w-4" />
                    </Button>
                  </a>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
