"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ReportSummary {
  totalReturns: number;
  pendingApprovals: number;
  awaitingReceipt: number;
  receivedPendingInspection: number;
  processedReturns: number;
  pendingRefunds: number;
  restockedQty: string;
  quarantinedQty: string;
  damagedOrWrittenOffQty: string;
  totalAuthorizedCredit: string;
  totalCreditNotesIssued: string;
  totalRefundsProcessed: string;
}

export default function SalesReturnReportsPage() {
  const [summary, setSummary] = React.useState<ReportSummary | null>(null);
  const [reasons, setReasons] = React.useState<Array<{ reason: string; count: number }>>([]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) return;
      const r = await fetch(`/api/sales-returns/reports?organizationId=${org.id}&companyId=${comp.id}`);
      if (r.ok) {
        const data = await r.json();
        setSummary(data.summary ?? null);
        setReasons(data.reasonsBreakdown ?? []);
      }
    });
  }, []);

  return (
    <PageContainer
      title="Customer Return & Refund Reconciliation"
      description="Return-to-Credit-Note financial reconciliation, Return-to-Inventory disposition breakdown, and reason analytics."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Return Financial Summary</CardTitle>
            <CardDescription>RMA vs issued Phase 7 Credit Notes &amp; Refunds</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Authorized RMA Credit</span>
              <MoneyDisplay amount={Number(summary?.totalAuthorizedCredit ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Issued Credit Notes</span>
              <MoneyDisplay amount={Number(summary?.totalCreditNotesIssued ?? 0)} />
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-medium">
              <span>Processed Cash/Bank Refunds</span>
              <MoneyDisplay amount={Number(summary?.totalRefundsProcessed ?? 0)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Inventory Disposition Summary</CardTitle>
            <CardDescription>Traceable quantities across inspection outcomes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm tabular-nums">
            <div className="flex justify-between">
              <span>Restocked (Saleable Stock)</span>
              <span className="font-medium">{summary?.restockedQty ?? "0.0000"}</span>
            </div>
            <div className="flex justify-between">
              <span>Quarantined / Repair</span>
              <span>{summary?.quarantinedQty ?? "0.0000"}</span>
            </div>
            <div className="flex justify-between">
              <span>Damaged / Written Off</span>
              <span>{summary?.damagedOrWrittenOffQty ?? "0.0000"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Return Reasons</CardTitle>
            <CardDescription>Frequency by customer return reason</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!reasons.length ? (
              <p className="text-[var(--text-secondary)]">No return reasons recorded yet.</p>
            ) : (
              reasons.map((r) => (
                <div key={r.reason} className="flex justify-between">
                  <span>{r.reason}</span>
                  <span className="font-medium tabular-nums">{r.count}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
