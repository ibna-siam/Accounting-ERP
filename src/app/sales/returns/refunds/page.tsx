"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/lib/stores/ui-store";

interface RefundRow {
  refund: {
    id: string;
    refundNumber: string;
    refundDate: string;
    refundMethod: string;
    amount: string;
    status: string;
  };
  customerName: string;
}

export default function CustomerRefundsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [refunds, setRefunds] = React.useState<RefundRow[]>([]);

  const loadRefunds = React.useCallback(async (orgId: string, compId: string) => {
    const r = await fetch(`/api/sales-returns/refunds?organizationId=${orgId}&companyId=${compId}`);
    if (r.ok) setRefunds((await r.json()).refunds ?? []);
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
        loadRefunds(org.id, comp.id);
      }
    });
  }, [loadRefunds]);

  async function handleRefundAction(refundId: string, action: "approve" | "process") {
    const res = await fetch("/api/sales-returns/refunds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId,
        companyId,
        refundId,
        ...(action === "process" ? { idempotencyKey: `ui-rfd-proc-${refundId}` } : {}),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `Refund ${action} failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `Refund ${action}ed`, variant: "success" });
    loadRefunds(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Customer Refunds"
      description="Separation-of-duties approval and GL-backed refund disbursements against issued customer credit notes."
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Customer Refund Register</CardTitle>
          <CardDescription>
            Processed cash/bank refunds post Dr Accounts Receivable / Cr Cash-Bank via AccountingPostingService
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {!refunds.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No customer refunds requested yet.</p>
          ) : (
            refunds.map((row) => (
              <div
                key={row.refund.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-medium">{row.refund.refundNumber}</span> — {row.customerName} ·{" "}
                  {row.refund.refundMethod} · {row.refund.refundDate}
                </div>
                <div className="flex items-center gap-2">
                  <MoneyDisplay amount={Number(row.refund.amount)} />
                  <StatusBadge
                    status={
                      row.refund.status === "PROCESSED"
                        ? "posted"
                        : row.refund.status === "REVERSED"
                          ? "voided"
                          : "awaiting_approval"
                    }
                  />
                  {row.refund.status === "PENDING_APPROVAL" && (
                    <Button size="sm" variant="secondary" onClick={() => handleRefundAction(row.refund.id, "approve")}>
                      Approve
                    </Button>
                  )}
                  {row.refund.status === "APPROVED" && (
                    <Button size="sm" onClick={() => handleRefundAction(row.refund.id, "process")}>
                      Process Refund
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
