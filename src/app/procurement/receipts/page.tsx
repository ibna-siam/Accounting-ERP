"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface GrnRow {
  grn: {
    id: string;
    grnNumber: string;
    receiptDate: string;
    status: string;
    totalReceivedValue: string;
    deliveryNoteReference: string | null;
  };
  poNumber: string;
  supplierName: string;
  warehouseCode: string;
}

export default function GoodsReceiptsPage() {
  const [receipts, setReceipts] = React.useState<GrnRow[]>([]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) return;
      const r = await fetch(
        `/api/procurement/receipts?organizationId=${org.id}&companyId=${comp.id}`
      );
      if (r.ok) setReceipts((await r.json()).receipts ?? []);
    });
  }, []);

  return (
    <PageContainer
      title="Goods Receipts (GRN)"
      description="Physical warehouse receipts linked to Purchase Orders and routed through the Phase 13 immutable stock ledger."
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Goods Receipt Register</CardTitle>
          <CardDescription>
            Accepted inventory quantities update FIFO/WAC stock layers automatically without duplicating Supplier Bill AP postings
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {!receipts.length ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No goods receipts posted yet. Issue a Purchase Order and post a GRN against it to record physical arrival.
            </p>
          ) : (
            receipts.map((row) => (
              <div
                key={row.grn.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-medium">{row.grn.grnNumber}</span> · PO{" "}
                  <span className="font-mono">{row.poNumber}</span> · {row.supplierName} ·{" "}
                  {row.warehouseCode} · {row.grn.receiptDate}
                </div>
                <div className="flex items-center gap-3">
                  <MoneyDisplay amount={Number(row.grn.totalReceivedValue)} />
                  <StatusBadge status={row.grn.status === "POSTED" ? "posted" : "voided"} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
