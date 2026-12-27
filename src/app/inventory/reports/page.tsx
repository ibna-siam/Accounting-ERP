"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ReconReport {
  asOfDate: string;
  subledgerValuation: string;
  glInventoryBalance: string;
  difference: string;
  isReconciled: boolean;
  accountBreakdown: Array<{ accountId: string; code: string; name: string; glBalance: string }>;
}

interface AgingReport {
  asOfDate: string;
  openLayerCount: number;
  summary: {
    bucket0To30Value: string;
    bucket31To60Value: string;
    bucket61To90Value: string;
    bucket90PlusValue: string;
    totalValue: string;
  };
}

export default function InventoryReportsPage() {
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [recon, setRecon] = React.useState<ReconReport | null>(null);
  const [aging, setAging] = React.useState<AgingReport | null>(null);
  const [cogsTotal, setCogsTotal] = React.useState("0.0000");

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) return;
      setOrganizationId(org.id);
      setCompanyId(comp.id);

      const [rRes, aRes, cRes] = await Promise.all([
        fetch(`/api/inventory/reports?organizationId=${org.id}&companyId=${comp.id}&type=reconciliation`),
        fetch(`/api/inventory/reports?organizationId=${org.id}&companyId=${comp.id}&type=aging`),
        fetch(`/api/inventory/reports?organizationId=${org.id}&companyId=${comp.id}&type=cogs`),
      ]);
      if (rRes.ok) setRecon((await rRes.json()).report ?? null);
      if (aRes.ok) setAging((await aRes.json()).report ?? null);
      if (cRes.ok) setCogsTotal((await cRes.json()).report?.totalCogs ?? "0.0000");
    });
  }, []);

  const exportUrl = (type: string) =>
    `/api/inventory/export?organizationId=${organizationId}&companyId=${companyId}&type=${type}`;

  return (
    <PageContainer
      title="Inventory Valuation, Aging & GL Reconciliation"
      description="Defensible FIFO receipt-layer aging, COGS summary, and subledger-to-General-Ledger reconciliation."
      actions={
        organizationId && companyId ? (
          <div className="flex flex-wrap gap-2">
            <a href={exportUrl("stock_on_hand")}>
              <Button variant="secondary" size="sm">
                <Download className="mr-1.5 h-4 w-4" /> Stock CSV
              </Button>
            </a>
            <a href={exportUrl("movements")}>
              <Button variant="secondary" size="sm">
                <Download className="mr-1.5 h-4 w-4" /> Movements CSV
              </Button>
            </a>
            <a href={exportUrl("cogs")}>
              <Button size="sm">
                <Download className="mr-1.5 h-4 w-4" /> COGS CSV
              </Button>
            </a>
          </div>
        ) : null
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span>Inventory-to-GL Reconciliation</span>
              {recon && <StatusBadge status={recon.isReconciled ? "reconciled" : "overdue"} />}
            </CardTitle>
            <CardDescription>
              Compares perpetual inventory subledger valuation against posted GL Inventory Asset accounts
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Subledger Valuation</span>
              <MoneyDisplay amount={Number(recon?.subledgerValuation ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Posted GL Inventory Balance</span>
              <MoneyDisplay amount={Number(recon?.glInventoryBalance ?? 0)} />
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-medium">
              <span>Variance (Subledger − GL)</span>
              <MoneyDisplay amount={Number(recon?.difference ?? 0)} />
            </div>
            <div className="flex justify-between pt-2 text-xs text-[var(--text-secondary)]">
              <span>Posted COGS Total (Sales Issues)</span>
              <MoneyDisplay amount={Number(cogsTotal)} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">FIFO Receipt-Layer Aging</CardTitle>
            <CardDescription>
              Based on {aging?.openLayerCount ?? 0} open cost layers as of {aging?.asOfDate ?? "today"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span>0 – 30 Days</span>
              <MoneyDisplay amount={Number(aging?.summary.bucket0To30Value ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span>31 – 60 Days</span>
              <MoneyDisplay amount={Number(aging?.summary.bucket31To60Value ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span>61 – 90 Days</span>
              <MoneyDisplay amount={Number(aging?.summary.bucket61To90Value ?? 0)} />
            </div>
            <div className="flex justify-between">
              <span>90+ Days</span>
              <MoneyDisplay amount={Number(aging?.summary.bucket90PlusValue ?? 0)} />
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-medium">
              <span>Total Aged Layer Value</span>
              <MoneyDisplay amount={Number(aging?.summary.totalValue ?? 0)} />
            </div>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
