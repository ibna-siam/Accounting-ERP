"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface MovementRow {
  id: string;
  movement: {
    id: string;
    transactionDate: string;
    movementType: string;
    sourceType: string;
    quantityDelta: string;
    runningQuantity: string;
    unitCost: string;
    totalCost: string;
    referenceNumber: string | null;
  };
  sku: string;
  itemName: string;
  warehouseCode: string;
}

export default function InventoryMovementsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [items, setItems] = React.useState<Array<{ id: string; sku: string; name: string }>>([]);
  const [warehouses, setWarehouses] = React.useState<Array<{ id: string; code: string; name: string }>>([]);
  const [movements, setMovements] = React.useState<MovementRow[]>([]);

  const [action, setAction] = React.useState<
    "receipt" | "opening_balance" | "issue" | "adjustment_increase" | "adjustment_decrease" | "write_off" | "customer_return" | "supplier_return"
  >("receipt");
  const [itemId, setItemId] = React.useState("");
  const [warehouseId, setWarehouseId] = React.useState("");
  const [quantity, setQuantity] = React.useState("1");
  const [unitCost, setUnitCost] = React.useState("0");
  const [transactionDate, setTransactionDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [mRes, iRes, wRes] = await Promise.all([
      fetch(`/api/inventory/movements?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/inventory/items?organizationId=${orgId}&companyId=${compId}&itemType=INVENTORY`),
      fetch(`/api/inventory/master?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (mRes.ok) {
      const raw = (await mRes.json()).movements ?? [];
      setMovements(raw.map((r: Omit<MovementRow, "id">) => ({ ...r, id: r.movement.id })));
    }
    if (iRes.ok) {
      const list = (await iRes.json()).items ?? [];
      setItems(list);
      if (list[0] && !itemId) setItemId(list[0].id);
    }
    if (wRes.ok) {
      const whs = (await wRes.json()).warehouses ?? [];
      setWarehouses(whs);
      if (whs[0] && !warehouseId) setWarehouseId(whs[0].id);
    }
  }, [itemId, warehouseId]);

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

  const isInbound =
    action === "receipt" ||
    action === "opening_balance" ||
    action === "adjustment_increase" ||
    action === "customer_return";

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !itemId || !warehouseId) return;
    const res = await fetch("/api/inventory/movements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId,
        companyId,
        itemId,
        warehouseId,
        quantity,
        ...(isInbound ? { unitCost } : {}),
        transactionDate,
        referenceNumber: referenceNumber || undefined,
        idempotencyKey: `ui-${action}-${Date.now()}`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Movement failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Movement posted", description: `Posted ${d.movement.movementType}.`, variant: "success" });
    setReferenceNumber("");
    loadData(organizationId, companyId);
  }

  const columns: ColumnDef<MovementRow>[] = [
    { key: "date", header: "Date", render: (r) => r.movement.transactionDate },
    { key: "sku", header: "Item", render: (r) => `${r.sku} — ${r.itemName}` },
    { key: "wh", header: "Warehouse", render: (r) => r.warehouseCode },
    { key: "type", header: "Movement", render: (r) => r.movement.movementType },
    { key: "qty", header: "Qty Delta", align: "right", render: (r) => r.movement.quantityDelta },
    { key: "running", header: "Running Qty", align: "right", render: (r) => r.movement.runningQuantity },
    {
      key: "cost",
      header: "Total Cost",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.movement.totalCost)} />,
    },
  ];

  return (
    <PageContainer
      title="Stock Movement Ledger"
      description="Post opening stock, purchase receipts, sales issues, returns, and adjustments backed by AccountingPostingService."
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Post Stock Operation</CardTitle>
          <CardDescription>Immutable ledger entry with FIFO / WAC costing and GL integration</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePost} className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Select
              label="Operation"
              value={action}
              onChange={(e) => setAction(e.target.value as typeof action)}
              options={[
                { value: "opening_balance", label: "Opening Stock" },
                { value: "receipt", label: "Purchase Receipt" },
                { value: "issue", label: "Sales Issue (COGS)" },
                { value: "customer_return", label: "Customer Return (Saleable)" },
                { value: "supplier_return", label: "Supplier Return" },
                { value: "adjustment_increase", label: "Adjustment Increase" },
                { value: "adjustment_decrease", label: "Adjustment Decrease" },
                { value: "write_off", label: "Inventory Write-Off" },
              ]}
            />
            <Select
              label="Item"
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              options={items.map((i) => ({ value: i.id, label: `${i.sku} — ${i.name}` }))}
            />
            <Select
              label="Warehouse"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` }))}
            />
            <TextInput label="Date" type="date" value={transactionDate} onChange={(e) => setTransactionDate(e.target.value)} required />
            <TextInput label="Quantity" type="number" step="0.0001" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
            {isInbound && (
              <TextInput label="Unit Cost" type="number" step="0.0001" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} required />
            )}
            <TextInput label="Reference #" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="BILL-001 / INV-001" />
            <div className="flex items-end">
              <Button type="submit" className="w-full">Post Movement</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Immutable Movement History</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={movements}
            emptyTitle="No movements posted yet"
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
