"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ReconData {
  activeAssetCount: number;
  register: { totalCost: string; totalAccumulatedDepreciation: string; netBookValue: string };
  generalLedger: { totalCost: string; totalAccumulatedDepreciation: string; netBookValue: string };
  variance: { costVariance: string; accumulatedDepreciationVariance: string; netBookValueVariance: string; isReconciled: boolean };
}

export default function FixedAssetReconciliationPage() {
  const [data, setData] = React.useState<ReconData | null>(null);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        const rRes = await fetch(`/api/fixed-assets/reconciliation?organizationId=${org.id}&companyId=${comp.id}`);
        if (rRes.ok) setData(await rRes.json());
      }
    });
  }, []);

  return (
    <PageContainer
      title="Fixed Asset GL Reconciliation"
      description="Compare Fixed Asset Register balances against General Ledger Asset and Accumulated Depreciation control accounts."
      actions={<Link href="/fixed-assets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>}
    >
      {data && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {data.variance.isReconciled ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
              ) : (
                <AlertCircle className="h-4 w-4 text-[var(--warning)]" />
              )}
              Register vs. General Ledger ({data.activeAssetCount} Active / Fully Depreciated Asset(s))
            </CardTitle>
            <CardDescription>
              Status: {data.variance.isReconciled ? "Reconciled (0.00 variance)" : "Discrepancy detected — review asset postings and GL entries"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-xs uppercase text-[var(--text-secondary)]">
                  <th className="py-2">Component</th>
                  <th className="py-2 text-right">Asset Register</th>
                  <th className="py-2 text-right">General Ledger</th>
                  <th className="py-2 text-right">Variance</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[var(--border-subtle)]/50">
                  <td className="py-2.5 font-medium">Gross Asset Cost</td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.register.totalCost)} /></td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.generalLedger.totalCost)} /></td>
                  <td className="py-2.5 text-right font-semibold"><MoneyDisplay amount={Number(data.variance.costVariance)} /></td>
                </tr>
                <tr className="border-b border-[var(--border-subtle)]/50">
                  <td className="py-2.5 font-medium">Accumulated Depreciation</td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.register.totalAccumulatedDepreciation)} /></td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.generalLedger.totalAccumulatedDepreciation)} /></td>
                  <td className="py-2.5 text-right font-semibold"><MoneyDisplay amount={Number(data.variance.accumulatedDepreciationVariance)} /></td>
                </tr>
                <tr className="font-bold">
                  <td className="py-2.5">Net Book Value</td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.register.netBookValue)} /></td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.generalLedger.netBookValue)} /></td>
                  <td className="py-2.5 text-right"><MoneyDisplay amount={Number(data.variance.netBookValueVariance)} /></td>
                </tr>
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </PageContainer>
  );
}
