"use client";

import * as React from "react";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/lib/stores/ui-store";

interface Summary {
  activeReservations: number;
  openPickLists: number;
  dispatchedShipments: number;
  deliveredShipments: number;
  uninvoicedDelivered: number;
}

interface ReservationRow {
  reservation: { id: string; quantityReserved: string; quantityConsumed: string; status: string };
  orderNumber: string;
  sku: string;
  itemName: string;
  warehouseCode: string;
}

interface ShipmentRow {
  shipment: { id: string; shipmentNumber: string; shipmentDate: string; status: string; trackingNumber: string | null };
  orderNumber: string;
  customerName: string;
  warehouseCode: string;
}

export default function OrderFulfillmentPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [summary, setSummary] = React.useState<Summary | null>(null);
  const [reservations, setReservations] = React.useState<ReservationRow[]>([]);
  const [shipments, setShipments] = React.useState<ShipmentRow[]>([]);

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const r = await fetch(`/api/sales-orders/reports?organizationId=${orgId}&companyId=${compId}`);
    if (r.ok) {
      const d = await r.json();
      setSummary(d.summary ?? null);
      setReservations(d.reservations ?? []);
      setShipments(d.shipments ?? []);
    }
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
        loadData(org.id, comp.id);
      }
    });
  }, [loadData]);

  async function handleConfirmDelivery(shipmentId: string) {
    const res = await fetch("/api/sales-orders/fulfillment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_delivery",
        organizationId,
        companyId,
        shipmentId,
        status: "DELIVERED",
        notes: "Confirmed delivered",
      }),
    });
    if (!res.ok) {
      pushToast({ title: "Could not update delivery", variant: "error" });
      return;
    }
    pushToast({ title: "Delivery confirmed", variant: "success" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Order Fulfillment, Reservations & Shipments"
      description="Warehouse stock reservations, picking, packing, dispatch COGS posting, and delivery confirmation."
      actions={
        <Link href="/sales/fulfillment/reports">
          <Button variant="secondary" size="sm">
            <BarChart3 className="mr-1.5 h-4 w-4" /> Fulfillment Reports
          </Button>
        </Link>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Stock Reservations</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{summary?.activeReservations ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open Pick Lists</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{summary?.openPickLists ?? 0}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Dispatched / Delivered</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary?.dispatchedShipments ?? 0} / {summary?.deliveredShipments ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Uninvoiced Delivered Orders</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{summary?.uninvoicedDelivered ?? 0}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Stock Reservations</CardTitle>
            <CardDescription>Available = On-Hand − Active Reserved (no artificial stock movements)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!reservations.length ? (
              <p className="text-sm text-[var(--text-secondary)]">No stock reservations recorded yet.</p>
            ) : (
              reservations.map((row) => (
                <div
                  key={row.reservation.id}
                  className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{row.orderNumber}</span> · {row.sku} ({row.warehouseCode})
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span>Res: {row.reservation.quantityReserved}</span>
                    <StatusBadge status={row.reservation.status === "ACTIVE" ? "awaiting_approval" : "posted"} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Shipments &amp; Deliveries</CardTitle>
            <CardDescription>Dispatched via Phase 13 Inventory Ledger (FIFO / WAC COGS)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!shipments.length ? (
              <p className="text-sm text-[var(--text-secondary)]">No shipments dispatched yet.</p>
            ) : (
              shipments.map((row) => (
                <div
                  key={row.shipment.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{row.shipment.shipmentNumber}</span> · {row.orderNumber} · {row.customerName}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={row.shipment.status === "DELIVERED" ? "reconciled" : "posted"} />
                    {row.shipment.status === "DISPATCHED" && (
                      <Button size="sm" variant="secondary" onClick={() => handleConfirmDelivery(row.shipment.id)}>
                        Confirm Delivery
                      </Button>
                    )}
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
