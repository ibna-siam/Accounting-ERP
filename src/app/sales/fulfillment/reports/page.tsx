"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Summary {
  totalOrders: number;
  awaitingApproval: number;
  confirmedOrders: number;
  partiallyFulfilled: number;
  fulfilledOrders: number;
  invoicedOrders: number;
  uninvoicedDelivered: number;
  totalOrderValue: string;
  totalInvoicedValue: string;
  uninvoicedOrderValue: string;
}

export default function FulfillmentReportsPage() {
  const [summary, setSummary] = React.useState<Summary | null>(null);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) return;
      const r = await fetch(`/api/sales-orders/reports?organizationId=${org.id}&companyId=${comp.id}`);
      if (r.ok) setSummary((await r.json()).summary ?? null);
    });
  }, []);

  return (
    <PageContainer
      title="Sales Order & Fulfillment Reports"
      description="Order-to-Invoice reconciliation, uninvoiced delivered orders, and operational fulfillment KPIs."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sales Order to Invoice Reconciliation</CardTitle>
            <CardDescription>Compares active sales order value against generated invoices</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Active Sales Order Value</span>
              <MoneyDisplay amount={Number(summary?.totalOrderValue ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Invoiced Value (Linked Invoices)</span>
              <MoneyDisplay amount={Number(summary?.totalInvoicedValue ?? 0)} />
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-medium">
              <span>Uninvoiced Order Backlog</span>
              <MoneyDisplay amount={Number(summary?.uninvoicedOrderValue ?? 0)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fulfillment Pipeline Breakdown</CardTitle>
            <CardDescription>Live company-scoped order counts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm tabular-nums">
            <div className="flex justify-between"><span>Awaiting Approval</span><span>{summary?.awaitingApproval ?? 0}</span></div>
            <div className="flex justify-between"><span>Confirmed (Ready to Pick)</span><span>{summary?.confirmedOrders ?? 0}</span></div>
            <div className="flex justify-between"><span>Partially Fulfilled</span><span>{summary?.partiallyFulfilled ?? 0}</span></div>
            <div className="flex justify-between"><span>Fulfilled</span><span>{summary?.fulfilledOrders ?? 0}</span></div>
            <div className="flex justify-between"><span>Invoiced</span><span>{summary?.invoicedOrders ?? 0}</span></div>
            <div className="flex justify-between font-medium"><span>Uninvoiced Delivered Orders</span><span>{summary?.uninvoicedDelivered ?? 0}</span></div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
