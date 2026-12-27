"use client";

import * as React from "react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/lib/stores/ui-store";

interface MatchRow {
  match: {
    id: string;
    status: string;
    orderedQty: string;
    receivedQty: string;
    billedQty: string;
    poAmount: string;
    billAmount: string;
    quantityVariance: string;
    amountVariance: string;
    withinTolerance: boolean;
    exceptionReason: string | null;
  };
  poNumber: string;
  billNumber: string | null;
  supplierName: string;
}

export default function ThreeWayMatchingPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [matches, setMatches] = React.useState<MatchRow[]>([]);

  const loadMatches = React.useCallback(async (orgId: string, compId: string) => {
    const r = await fetch(
      `/api/procurement/matching?organizationId=${orgId}&companyId=${compId}`
    );
    if (r.ok) setMatches((await r.json()).matches ?? []);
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
        loadMatches(org.id, comp.id);
      }
    });
  }, [loadMatches]);

  async function handleApproveException(matchId: string) {
    const reason = window.prompt("Enter mandatory audit justification for exception approval:");
    if (!reason || reason.trim().length < 5) return;
    const res = await fetch("/api/procurement/matching", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve_exception",
        organizationId,
        companyId,
        matchId,
        reason,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Override failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Exception approved & audited", variant: "success" });
    loadMatches(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Three-Way Matching (PO ↔ GRN ↔ Supplier Bill)"
      description="Verify ordered, received, and billed quantities & amounts against configurable company tolerances."
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Matching Results &amp; Exceptions</CardTitle>
          <CardDescription>Mismatches outside tolerance require explicit authorized override with audit justification</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!matches.length ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No three-way match evaluations recorded yet.
            </p>
          ) : (
            matches.map((row) => (
              <div
                key={row.match.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <span className="font-mono font-medium">{row.poNumber}</span> ↔{" "}
                  <span className="font-mono">{row.billNumber ?? "Draft Bill"}</span> — {row.supplierName}
                  <div className="text-xs text-[var(--text-secondary)]">
                    Qty (Ord/Rec/Bill): {row.match.orderedQty} / {row.match.receivedQty} / {row.match.billedQty} ·
                    Amount Variance: <MoneyDisplay amount={Number(row.match.amountVariance)} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    status={
                      row.match.withinTolerance || row.match.status === "EXCEPTION_APPROVED"
                        ? "reconciled"
                        : "overdue"
                    }
                  />
                  <span className="text-xs font-medium">{row.match.status}</span>
                  {!row.match.withinTolerance && row.match.status !== "EXCEPTION_APPROVED" && (
                    <Button size="sm" variant="secondary" onClick={() => handleApproveException(row.match.id)}>
                      Approve Exception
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
