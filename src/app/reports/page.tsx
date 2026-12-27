"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, Calculator, FileSpreadsheet, Layers, Scale, Wallet } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const REPORT_CARDS = [
  {
    title: "Trial Balance",
    description: "Opening, period movement, and closing debit/credit balances with exact GL balance verification.",
    href: "/reports/trial-balance",
    icon: Scale,
    group: "Core Financial Statements",
  },
  {
    title: "Profit & Loss Statement",
    description: "Revenue, COGS, Gross Profit, Operating Expenses, and Net Profit with comparative period analysis.",
    href: "/reports/profit-and-loss",
    icon: FileSpreadsheet,
    group: "Core Financial Statements",
  },
  {
    title: "Balance Sheet",
    description: "Assets, Liabilities, and Equity as of any date with Assets = Liabilities + Equity equation check.",
    href: "/reports/balance-sheet",
    icon: BarChart3,
    group: "Core Financial Statements",
  },
  {
    title: "Cash Flow Statement",
    description: "Indirect method Operating, Investing, and Financing cash flows reconciled to GL Cash & Bank.",
    href: "/reports/cash-flow",
    icon: Wallet,
    group: "Core Financial Statements",
  },
  {
    title: "Management Analytics & Ratios",
    description: "Monthly revenue/expense trends, top customers, expense breakdown, and deterministic financial ratios.",
    href: "/reports/management",
    icon: Calculator,
    group: "Management & Operational Reports",
  },
  {
    title: "General Ledger Drill-Down",
    description: "Account-level transaction ledger with running balances, references, and reversal traceability.",
    href: "/accounting/general-ledger",
    icon: Layers,
    group: "Management & Operational Reports",
  },
  {
    title: "Accounts Receivable Aging",
    description: "Customer open balances, aging buckets, and AR GL control-account reconciliation.",
    href: "/sales/accounts-receivable",
    icon: Scale,
    group: "Management & Operational Reports",
  },
  {
    title: "Accounts Payable Aging",
    description: "Supplier open bills, aging buckets, and AP GL control-account reconciliation.",
    href: "/accounts-payable",
    icon: Scale,
    group: "Management & Operational Reports",
  },
];

export default function ReportsHubPage() {
  return (
    <PageContainer
      title="Financial Reports & Statements"
      description="Authoritative financial statements and management reports derived exclusively from posted General Ledger entries."
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {REPORT_CARDS.map((r) => {
          const Icon = r.icon;
          return (
            <Link key={r.href} href={r.href} className="group block">
              <Card className="h-full transition-shadow hover:shadow-md">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <ArrowRight className="h-4 w-4 text-[var(--text-secondary)] transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <CardTitle className="text-base">{r.title}</CardTitle>
                  <CardDescription>{r.group}</CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-[var(--text-secondary)]">{r.description}</CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </PageContainer>
  );
}
