"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface ItemRow {
  id: string;
  sku: string;
  name: string;
  itemType: string;
  valuationMethod: string;
  baseUnitCode: string;
  quantityOnHand: string;
  inventoryValue: string;
  defaultCost: string;
  sellingPrice: string;
  isActive: boolean;
}

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export default function InventoryItemsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [items, setItems] = React.useState<ItemRow[]>([]);
  const [warehouses, setWarehouses] = React.useState<WarehouseRow[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [sku, setSku] = React.useState("");
  const [name, setName] = React.useState("");
  const [itemType, setItemType] = React.useState<"INVENTORY" | "NON_INVENTORY" | "SERVICE">("INVENTORY");
  const [valuationMethod, setValuationMethod] = React.useState<"FIFO" | "WEIGHTED_AVERAGE">("FIFO");
  const [baseUnitCode, setBaseUnitCode] = React.useState("PCS");
  const [defaultCost, setDefaultCost] = React.useState("0");
  const [sellingPrice, setSellingPrice] = React.useState("0");

  const [whCode, setWhCode] = React.useState("");
  const [whName, setWhName] = React.useState("");

  const loadAll = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [itemsRes, masterRes] = await Promise.all([
      fetch(`/api/inventory/items?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/inventory/master?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (itemsRes.ok) setItems((await itemsRes.json()).items ?? []);
    if (masterRes.ok) setWarehouses((await masterRes.json()).warehouses ?? []);
    setLoading(false);
  }, []);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadAll(org.id, comp.id);
      }
    });
  }, [loadAll]);

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/inventory/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        sku,
        name,
        itemType,
        valuationMethod,
        baseUnitCode,
        defaultCost,
        sellingPrice,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Could not create item", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Item created", description: `${d.item.sku} added.`, variant: "success" });
    setSku("");
    setName("");
    loadAll(organizationId, companyId);
  }

  async function handleCreateWarehouse(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/inventory/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_warehouse",
        organizationId,
        companyId,
        code: whCode,
        name: whName,
        isDefault: warehouses.length === 0,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Could not create warehouse", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Warehouse created", description: `${d.warehouse.code} ready.`, variant: "success" });
    setWhCode("");
    setWhName("");
    loadAll(organizationId, companyId);
  }

  const columns: ColumnDef<ItemRow>[] = [
    { key: "sku", header: "SKU", render: (r) => <span className="font-mono font-medium">{r.sku}</span> },
    { key: "name", header: "Item Name", render: (r) => r.name },
    { key: "itemType", header: "Type", render: (r) => r.itemType },
    { key: "valuationMethod", header: "Costing", render: (r) => r.valuationMethod },
    {
      key: "quantityOnHand",
      header: "On Hand",
      align: "right",
      render: (r) => `${r.quantityOnHand} ${r.baseUnitCode}`,
    },
    {
      key: "inventoryValue",
      header: "Valuation",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.inventoryValue)} />,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.isActive ? "posted" : "voided"} />,
    },
  ];

  return (
    <PageContainer
      title="Products, Services & Warehouses"
      description="Manage inventory-tracked items, non-inventory goods, services, and multi-warehouse locations."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New Catalog Item</CardTitle>
            <CardDescription>Supports Inventory (FIFO / WAC), Non-Inventory, and Service items</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateItem} className="grid gap-3 sm:grid-cols-2">
              <TextInput label="SKU" value={sku} onChange={(e) => setSku(e.target.value)} required placeholder="SKU-1001" />
              <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Industrial Widget" />
              <Select
                label="Item Type"
                value={itemType}
                onChange={(e) => setItemType(e.target.value as "INVENTORY" | "NON_INVENTORY" | "SERVICE")}
                options={[
                  { value: "INVENTORY", label: "Inventory (Tracked)" },
                  { value: "NON_INVENTORY", label: "Non-Inventory" },
                  { value: "SERVICE", label: "Service" },
                ]}
              />
              <Select
                label="Valuation Method"
                value={valuationMethod}
                onChange={(e) => setValuationMethod(e.target.value as "FIFO" | "WEIGHTED_AVERAGE")}
                options={[
                  { value: "FIFO", label: "FIFO (Cost Layers)" },
                  { value: "WEIGHTED_AVERAGE", label: "Weighted Average (Perpetual)" },
                ]}
              />
              <TextInput label="Base Unit" value={baseUnitCode} onChange={(e) => setBaseUnitCode(e.target.value)} />
              <TextInput label="Default Cost" type="number" step="0.0001" value={defaultCost} onChange={(e) => setDefaultCost(e.target.value)} />
              <TextInput label="Selling Price" type="number" step="0.0001" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
              <div className="flex items-end">
                <Button type="submit" className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" /> Create Item
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Warehouses</CardTitle>
            <CardDescription>Stock balances and FIFO layers are tracked per warehouse</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateWarehouse} className="grid gap-3 sm:grid-cols-3">
              <TextInput label="Code" value={whCode} onChange={(e) => setWhCode(e.target.value)} required placeholder="WH-MAIN" />
              <TextInput label="Warehouse Name" value={whName} onChange={(e) => setWhName(e.target.value)} required placeholder="Main Distribution" />
              <div className="flex items-end">
                <Button type="submit" variant="secondary" className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" /> Add Warehouse
                </Button>
              </div>
            </form>
            <div className="space-y-2">
              {warehouses.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{w.code}</span> — {w.name}
                  </div>
                  <StatusBadge status={w.isActive ? "posted" : "voided"} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">Catalog Items</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={items}
            loading={loading}
            emptyTitle="No inventory items yet"
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
