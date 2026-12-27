"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  FileCheck2,
  FileSpreadsheet,
  Landmark,
  Scale,
} from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ReconciliationSummary {
  asOfDate: string;
  boxes: {
    outputTaxAmount: string;
    recoverableInputTax: string;
    nonRecoverableInputTax: string;
    adjustmentsAmount: string;
    netTaxPayable: string;
    netTaxRecoverable: string;
  };
  registerNetLiability: string;
  glOutputLiability: string;
  glInputAsset: string;
  glNetTaxPosition: string;
  difference: string;
  isReconciled: boolean;
  withholdingPayableOutstanding: string;
  transactionCount: number;
  adjustmentCount: number;
}

export default function TaxControlCenterPage() {
  const [reconciliation, setReconciliation] = React.useState<ReconciliationSummary | null>(null);
  const [counts, setCounts] = React.useState({ jurisdictions: 0, codes: 0, whtCodes: 0 });

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (!org?.id || !comp?.id) return;

      const [repRes, cfgRes] = await Promise.all([
        fetch(`/api/tax/reports?organizationId=${org.id}&companyId=${comp.id}`),
        fetch(`/api/tax/configuration?organizationId=${org.id}&companyId=${comp.id}`),
      ]);
      if (repRes.ok) {
        const rep = await repRes.json();
        setReconciliation(rep.reconciliation ?? null);
      }
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        setCounts({
          jurisdictions: cfg.jurisdictions?.length ?? 0,
          codes: cfg.codes?.length ?? 0,
          whtCodes: cfg.withholdingCodes?.length ?? 0,
        });
      }
    });
  }, []);

  return (
    <PageContainer
      title="Tax, VAT/GST & Withholding Control Center"
      description="Centralized tax registrations, tax codes, input/output tax register, withholding deductions, VAT/GST return preparation, and GL reconciliation."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/tax/codes">
            <Button variant="secondary" size="sm">
              <Landmark className="mr-1.5 h-4 w-4" /> Jurisdictions &amp; Codes
            </Button>
          </Link>
          <Link href="/tax/returns">
            <Button size="sm">
              <FileCheck2 className="mr-1.5 h-4 w-4" /> VAT/GST Returns
            </Button>
          </Link>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Output Tax Collected</CardDescription>
            <CardTitle className="text-xl">
              <MoneyDisplay amount={Number(reconciliation?.boxes.outputTaxAmount ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Posted sales invoices net of credit notes
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Recoverable Input Tax</CardDescription>
            <CardTitle className="text-xl">
              <MoneyDisplay amount={Number(reconciliation?.boxes.recoverableInputTax ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Posted supplier bills net of supplier credits
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Net VAT / GST Position</CardDescription>
            <CardTitle className="text-xl">
              <MoneyDisplay amount={Number(reconciliation?.registerNetLiability ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Output minus recoverable input + posted adjustments
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Withholding Tax Payable</CardDescription>
            <CardTitle className="text-xl">
              <MoneyDisplay amount={Number(reconciliation?.withholdingPayableOutstanding ?? 0)} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--text-secondary)]">
            Unremitted supplier WHT deductions
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Tax Register vs General Ledger Reconciliation</CardTitle>
            <CardDescription>
              Compares centralized tax register net liability against posted GL Output &amp; Input tax control accounts
            </CardDescription>
          </div>
          <StatusBadge status={reconciliation?.isReconciled !== false ? "reconciled" : "overdue"} />
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Tax Register Net Liability</div>
            <div className="mt-1 font-semibold">
              <MoneyDisplay amount={Number(reconciliation?.registerNetLiability ?? 0)} />
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">GL Output Tax Liability</div>
            <div className="mt-1 font-semibold">
              <MoneyDisplay amount={Number(reconciliation?.glOutputLiability ?? 0)} />
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">GL Input Tax Asset</div>
            <div className="mt-1 font-semibold">
              <MoneyDisplay amount={Number(reconciliation?.glInputAsset ?? 0)} />
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Reconciliation Variance</div>
            <div className="mt-1 font-semibold">
              <MoneyDisplay amount={Number(reconciliation?.difference ?? 0)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="h-4 w-4 text-[var(--brand-primary)]" />
              Jurisdictions &amp; Tax Codes
            </CardTitle>
            <CardDescription>
              {counts.jurisdictions} registrations · {counts.codes} tax codes · {counts.whtCodes} WHT codes
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-between items-center">
            <span className="text-xs text-[var(--text-secondary)]">
              Manage VAT/GST/Sales Tax registrations, masked tax IDs, and effective-dated rates.
            </span>
            <Link href="/tax/codes">
              <Button variant="secondary" size="sm">
                Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4 text-[var(--brand-primary)]" />
              Tax Transaction Register &amp; Adjustments
            </CardTitle>
            <CardDescription>
              {reconciliation?.transactionCount ?? 0} posted tax lines · {reconciliation?.adjustmentCount ?? 0} posted adjustments
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-between items-center">
            <span className="text-xs text-[var(--text-secondary)]">
              Inspect consolidated input/output tax lines, post controlled adjustments, and export CSV.
            </span>
            <Link href="/tax/transactions">
              <Button variant="secondary" size="sm">
                Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BadgePercent className="h-4 w-4 text-[var(--brand-primary)]" />
              Withholding Tax (WHT)
            </CardTitle>
            <CardDescription>Supplier WHT deductions, customer WHT certificates &amp; GL postings</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-between items-center">
            <span className="text-xs text-[var(--text-secondary)]">
              Configure WHT rates and record balanced payable/receivable certificate deductions.
            </span>
            <Link href="/tax/withholding">
              <Button variant="secondary" size="sm">
                Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-4 w-4 text-[var(--brand-primary)]" />
              Tax Periods &amp; VAT/GST Returns
            </CardTitle>
            <CardDescription>Period management, box aggregation, approval &amp; PDF export</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-between items-center">
            <span className="text-xs text-[var(--text-secondary)]">
              Prepare internal return snapshots with separation-of-duties approval and lock controls.
            </span>
            <Link href="/tax/returns">
              <Button variant="secondary" size="sm">
                Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
        <span>
          Compliance Note: Draft and voided invoices/bills are strictly excluded from the tax register. Prepared VAT/GST returns represent auditable internal compliance snapshots and do not constitute automated electronic filing with government tax authorities.
        </span>
      </div>
    </PageContainer>
  );
}
