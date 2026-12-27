"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { FileDown } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface OrderDetail {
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
  lines: Array<{
    id: string;
    description: string;
    quantityOrdered: string;
    quantityReserved: string;
    quantityPicked: string;
    quantityPacked: string;
    quantityShipped: string;
    quantityInvoiced: string;
    lineTotal: string;
  }>;
}

export default function SalesOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [detail, setDetail] = React.useState<OrderDetail | null>(null);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id || !params?.id) return;
      setOrganizationId(org.id);
      setCompanyId(comp.id);
      const r = await fetch(
        `/api/sales-orders/${params.id}?organizationId=${org.id}&companyId=${comp.id}`
      );
      if (r.ok) setDetail(await r.json());
    });
  }, [params?.id]);

  const pdfLink = (docType: string) =>
    `/api/sales-orders/${params?.id}/pdf?organizationId=${organizationId}&companyId=${companyId}&docType=${docType}`;

  return (
    <PageContainer
      title={detail ? `${detail.order.orderNumber} (Rev ${detail.order.amendmentNumber})` : "Sales Order Detail"}
      description={detail ? `${detail.customerName} · Ordered ${detail.order.orderDate}` : "Loading order…"}
      actions={
        detail ? (
          <div className="flex flex-wrap gap-2">
            <a href={pdfLink("SALES_ORDER")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm"><FileDown className="mr-1.5 h-4 w-4" /> Order PDF</Button>
            </a>
            <a href={pdfLink("PICKING_LIST")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm"><FileDown className="mr-1.5 h-4 w-4" /> Pick List</Button>
            </a>
            <a href={pdfLink("PACKING_SLIP")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm"><FileDown className="mr-1.5 h-4 w-4" /> Packing Slip</Button>
            </a>
            <a href={pdfLink("DELIVERY_NOTE")} target="_blank" rel="noreferrer">
              <Button size="sm"><FileDown className="mr-1.5 h-4 w-4" /> Delivery Note</Button>
            </a>
          </div>
        ) : null
      }
    >
      {detail && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>Line-Level Fulfillment Progress</span>
              <div className="flex items-center gap-2">
                <StatusBadge status={detail.order.status === "FULFILLED" ? "posted" : "draft"} />
                <MoneyDisplay amount={Number(detail.order.totalAmount)} />
              </div>
            </CardTitle>
            <CardDescription>
              Ordered → Reserved → Picked → Packed → Shipped → Invoiced
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {detail.lines.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div className="font-medium">{l.description}</div>
                <div className="flex flex-wrap gap-3 text-xs tabular-nums text-[var(--text-secondary)]">
                  <span>Ord: {l.quantityOrdered}</span>
                  <span>Res: {l.quantityReserved}</span>
                  <span>Pick: {l.quantityPicked}</span>
                  <span>Pack: {l.quantityPacked}</span>
                  <span>Ship: {l.quantityShipped}</span>
                  <span>Inv: {l.quantityInvoiced}</span>
                  <MoneyDisplay amount={Number(l.lineTotal)} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
