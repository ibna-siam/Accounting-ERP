"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeftRight, BarChart3, Layers, Package, Warehouse } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface SummaryData {
  totalUniqueItems: number;
  totalCatalogItems: number;
  totalWarehouses: number;
  totalQuantity: string;
  totalValuation: string;
  lowStockCount: number;
  outOfStockCount: number;
  stockByWarehouse: Array<{ warehouseId: string; code: string; name: string; totalValue: string }>;
  recentMovements: Array<{
    movement: {
      id: string;
      transactionDate: string;
      movementType: string;
      quantityDelta: string;
      totalCost: string;
      referenceNumber: string | null;
    };
    sku: string;
    itemName: string;
    warehouseCode: string;
  }>;
}

export default function InventoryDashboardPage() {
  const [summary, setSummary] = React.useState<SummaryData | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) {
        setLoading(false);
        return;
      }
      const r = await fetch(
        `/api/inventory/reports?organizationId=${org.id}&companyId=${comp.id}&type=summary`
      );
      if (r.ok) {
        setSummary((await r.json()).report ?? null);
      }
      setLoading(false);
    });
  }, []);

  return (
    <PageContainer
      title="Inventory Management"
      description="Multi-warehouse stock ledger, FIFO & Weighted Average costing, COGS, and GL reconciliation."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/inventory/items">
            <Button variant="secondary" size="sm">
              <Package className="mr-1.5 h-4 w-4" /> Items & Warehouses
            </Button>
          </Link>
          <Link href="/inventory/movements">
            <Button variant="secondary" size="sm">
              <Layers className="mr-1.5 h-4 w-4" /> Stock Ledger
            </Button>
          </Link>
          <Link href="/inventory/transfers">
            <Button variant="secondary" size="sm">
              <ArrowLeftRight className="mr-1.5 h-4 w-4" /> Transfers & Counts
            </Button>
          </Link>
          <Link href="/inventory/reports">
            <Button size="sm">
              <BarChart3 className="mr-1.5 h-4 w-4" /> Valuation & GL Recon
            </Button>
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Inventory Valuation</CardDescription>
            <CardTitle className="text-2xl">
              <MoneyDisplay amount={Number(summary?.totalValuation ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Live subledger value across active warehouses
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Tracked Inventory Items</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary?.totalUniqueItems ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            {summary?.totalCatalogItems ?? 0} total catalog items · {summary?.totalWarehouses ?? 0} warehouses
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Low-Stock Alerts</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{summary?.lowStockCount ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Items at or below reorder threshold
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Out-of-Stock Items</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{summary?.outOfStockCount ?? 0}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Zero on-hand quantity across warehouses
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Warehouse className="h-4 w-4 text-[var(--accent-primary)]" /> Value by Warehouse
            </CardTitle>
            <CardDescription>Current perpetual valuation per location</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <p className="text-sm text-[var(--text-secondary)]">Loading warehouses…</p>
            ) : !summary?.stockByWarehouse.length ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No warehouses configured yet. Create a warehouse in Items &amp; Warehouses.
              </p>
            ) : (
              summary.stockByWarehouse.map((w) => (
                <div
                  key={w.warehouseId}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3"
                >
                  <div>
                    <div className="text-sm font-medium">{w.name}</div>
                    <div className="text-xs text-[var(--text-secondary)]">{w.code}</div>
                  </div>
                  <MoneyDisplay amount={Number(w.totalValue)} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Recent Stock Movements</CardTitle>
            <CardDescription>Immutable inventory movement ledger</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-[var(--text-secondary)]">Loading movements…</p>
            ) : !summary?.recentMovements.length ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No stock movements posted yet. Record Opening Stock or a Purchase Receipt to begin.
              </p>
            ) : (
              <div className="space-y-2">
                {summary.recentMovements.map((row) => (
                  <div
                    key={row.movement.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {row.movement.transactionDate}
                      </span>{" "}
                      <span className="font-medium">{row.sku}</span> — {row.itemName}{" "}
                      <span className="text-xs text-[var(--text-secondary)]">
                        ({row.warehouseCode})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <StatusBadge status="posted" />
                      <span className="font-medium">{row.movement.movementType}</span>
                      <span>Qty: {row.movement.quantityDelta}</span>
                      <MoneyDisplay amount={Number(row.movement.totalCost)} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
