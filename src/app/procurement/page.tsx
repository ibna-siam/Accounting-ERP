"use client";

import * as React from "react";
import Link from "next/link";
import { ClipboardCheck, FileText, PackageCheck, Scale, ShoppingBag } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface SummaryReport {
  totalPos: number;
  draftPos: number;
  pendingApprovals: number;
  issuedPos: number;
  partiallyReceivedPos: number;
  receivedPos: number;
  pendingRequisitions: number;
  matchingExceptions: number;
  openCommitmentTotal: string;
  totalOrderedValue: string;
  totalReceivedValue: string;
  totalBilledValue: string;
}

interface OpenOrderRow {
  poId: string;
  poNumber: string;
  revisionNumber: number;
  supplierName: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  status: string;
  totalAmount: string;
  openCommitmentAmount: string;
}

export default function ProcurementDashboardPage() {
  const [summary, setSummary] = React.useState<SummaryReport | null>(null);
  const [openOrders, setOpenOrders] = React.useState<OpenOrderRow[]>([]);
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
        `/api/procurement/matching?organizationId=${org.id}&companyId=${comp.id}&report=summary`
      );
      if (r.ok) {
        const data = await r.json();
        setSummary(data.summary ?? null);
        setOpenOrders(data.openOrders ?? []);
      }
      setLoading(false);
    });
  }, []);

  return (
    <PageContainer
      title="Procurement & Purchase Orders"
      description="End-to-end requisitions, supplier quotations, PO approvals, goods receipts, 3-way matching, and budget commitments."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/procurement/requisitions">
            <Button variant="secondary" size="sm">
              <FileText className="mr-1.5 h-4 w-4" /> Requisitions &amp; Quotes
            </Button>
          </Link>
          <Link href="/procurement/orders">
            <Button size="sm">
              <ShoppingBag className="mr-1.5 h-4 w-4" /> Purchase Orders
            </Button>
          </Link>
          <Link href="/procurement/receipts">
            <Button variant="secondary" size="sm">
              <PackageCheck className="mr-1.5 h-4 w-4" /> Goods Receipts
            </Button>
          </Link>
          <Link href="/procurement/matching">
            <Button variant="secondary" size="sm">
              <Scale className="mr-1.5 h-4 w-4" /> 3-Way Matching
            </Button>
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open Purchase Commitments</CardDescription>
            <CardTitle className="text-2xl">
              <MoneyDisplay amount={Number(summary?.openCommitmentTotal ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Approved &amp; unbilled PO exposure (excludes drafts &amp; requisitions)
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending Approvals</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {(summary?.pendingApprovals ?? 0) + (summary?.pendingRequisitions ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            {summary?.pendingApprovals ?? 0} POs · {summary?.pendingRequisitions ?? 0} requisitions
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active / Issued POs</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {(summary?.issuedPos ?? 0) + (summary?.partiallyReceivedPos ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            {summary?.receivedPos ?? 0} fully received · {summary?.totalPos ?? 0} total
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>3-Way Matching Exceptions</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {summary?.matchingExceptions ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Variances exceeding configured quantity/price tolerances
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardCheck className="h-4 w-4 text-[var(--accent-primary)]" /> Open Purchase Orders &amp; Commitments
          </CardTitle>
          <CardDescription>Approved, issued, and partially received orders</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading procurement summary…</p>
          ) : !openOrders.length ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No open purchase orders yet. Create a requisition or purchase order to get started.
            </p>
          ) : (
            <div className="space-y-2">
              {openOrders.map((po) => (
                <div
                  key={po.poId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">
                      {po.poNumber} (Rev {po.revisionNumber})
                    </span>{" "}
                    — {po.supplierName} · Ordered {po.orderDate}
                  </div>
                  <div className="flex items-center gap-3 tabular-nums">
                    <StatusBadge status={po.status === "ISSUED" ? "posted" : "awaiting_approval"} />
                    <span className="text-xs text-[var(--text-secondary)]">Open Commitment:</span>
                    <MoneyDisplay amount={Number(po.openCommitmentAmount)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
