"use client";

import * as React from "react";
import Link from "next/link";
import { FileDown, Plus, Truck } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface OrderRow {
  order: {
    id: string;
    orderNumber: string;
    amendmentNumber: number;
    orderDate: string;
    status: string;
    billingStatus: string;
    totalAmount: string;
  };
  customerName: string;
}

export default function SalesOrdersPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [orders, setOrders] = React.useState<OrderRow[]>([]);
  const [customers, setCustomers] = React.useState<Array<{ id: string; displayName: string }>>([]);
  const [warehouses, setWarehouses] = React.useState<Array<{ id: string; code: string; name: string }>>([]);

  const [customerId, setCustomerId] = React.useState("");
  const [warehouseId, setWarehouseId] = React.useState("");
  const [orderDate, setOrderDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = React.useState("");
  const [quantityOrdered, setQuantityOrdered] = React.useState("1");
  const [unitPrice, setUnitPrice] = React.useState("0");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [oRes, cRes, wRes] = await Promise.all([
      fetch(`/api/sales-orders?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=CUSTOMER`),
      fetch(`/api/inventory/master?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (oRes.ok) setOrders((await oRes.json()).orders ?? []);
    if (cRes.ok) {
      const list = (await cRes.json()).contacts ?? [];
      setCustomers(list);
      if (list[0] && !customerId) setCustomerId(list[0].id);
    }
    if (wRes.ok) {
      const whs = (await wRes.json()).warehouses ?? [];
      setWarehouses(whs);
      if (whs[0] && !warehouseId) setWarehouseId(whs[0].id);
    }
  }, [customerId, warehouseId]);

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

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !customerId) return;
    const res = await fetch("/api/sales-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        organizationId,
        companyId,
        customerId,
        warehouseId: warehouseId || null,
        orderDate,
        lines: [{ description, quantityOrdered, unitCode: "PCS", unitPrice }],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Could not create order", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Sales Order created", description: d.order.orderNumber, variant: "success" });
    setDescription("");
    loadData(organizationId, companyId);
  }

  async function handleOrderAction(
    orderId: string,
    action: "submit" | "approve" | "confirm" | "generate_invoice"
  ) {
    const res = await fetch(`/api/sales-orders/${orderId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId,
        companyId,
        ...(action === "generate_invoice" ? { issueDate: new Date().toISOString().slice(0, 10) } : {}),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `Action failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({
      title: action === "generate_invoice" ? "Draft Invoice generated" : `Order ${action}ed`,
      variant: "success",
    });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Sales Orders"
      description="Customer order lifecycle from draft and approval through confirmation, stock reservation, fulfillment, and invoicing."
      actions={
        <Link href="/sales/fulfillment">
          <Button variant="secondary" size="sm">
            <Truck className="mr-1.5 h-4 w-4" /> Fulfillment &amp; Shipments
          </Button>
        </Link>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New Direct Sales Order</CardTitle>
          <CardDescription>Zero premature revenue recognition: invoices are generated separately via Phase 7</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateOrder} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Select
              label="Customer"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              options={customers.map((c) => ({ value: c.id, label: c.displayName }))}
            />
            <Select
              label="Warehouse"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
            />
            <TextInput label="Order Date" type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
            <TextInput label="Description" value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Finished Goods" />
            <TextInput label="Qty" type="number" step="0.0001" value={quantityOrdered} onChange={(e) => setQuantityOrdered(e.target.value)} required />
            <TextInput label="Unit Price" type="number" step="0.0001" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} required />
            <div className="sm:col-span-3 lg:col-span-6 flex justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create Sales Order
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Sales Order Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!orders.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No sales orders created yet.</p>
          ) : (
            orders.map(({ order, customerName }) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <Link href={`/sales/orders/${order.id}`} className="font-mono font-medium underline">
                    {order.orderNumber} (Rev {order.amendmentNumber})
                  </Link>{" "}
                  — {customerName} · {order.orderDate}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MoneyDisplay amount={Number(order.totalAmount)} />
                  <StatusBadge
                    status={
                      order.status === "CONFIRMED" || order.status === "FULFILLED" || order.status === "INVOICED"
                        ? "posted"
                        : "draft"
                    }
                  />
                  {order.status === "DRAFT" && (
                    <Button size="sm" variant="secondary" onClick={() => handleOrderAction(order.id, "submit")}>
                      Submit Order
                    </Button>
                  )}
                  {order.status === "SUBMITTED" && (
                    <Button size="sm" variant="secondary" onClick={() => handleOrderAction(order.id, "approve")}>
                      Approve
                    </Button>
                  )}
                  {order.status === "APPROVED" && (
                    <Button size="sm" onClick={() => handleOrderAction(order.id, "confirm")}>
                      Confirm
                    </Button>
                  )}
                  {(order.status === "CONFIRMED" || order.status === "FULFILLED") &&
                    order.billingStatus !== "FULLY_INVOICED" && (
                      <Button size="sm" variant="secondary" onClick={() => handleOrderAction(order.id, "generate_invoice")}>
                        Create Invoice
                      </Button>
                    )}
                  <a
                    href={`/api/sales-orders/${order.id}/pdf?organizationId=${organizationId}&companyId=${companyId}&docType=SALES_ORDER`}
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
