"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarClock,
  FilePlus2,
  Landmark,
  Receipt,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  FinancialPeriodSelector,
  FinancialSummaryCard,
  MoneyDisplay,
  StatCard,
} from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { useSession } from "@/lib/auth/client";
import { useUiStore } from "@/lib/stores/ui-store";

interface LiveJournalRow {
  id: string;
  date: string;
  reference: string;
  description: string;
  status: TransactionStatusType;
  debit: number;
  credit: number;
}

interface LiveDashboardSummary {
  meta: { companyName: string; currencyCode: string };
  kpis: {
    totalRevenue: string;
    totalExpenses: string;
    netProfit: string;
    cashAndBankPosition: string;
    accountsReceivable: string;
    accountsPayable: string;
  };
  monthlyTrend: Array<{ month: string; revenue: string; expenses: string; netProfit: string }>;
}

const TX_COLUMNS: ColumnDef<LiveJournalRow>[] = [
  {
    key: "date",
    header: "Date",
    sortable: true,
    sortValue: (r) => r.date,
    render: (r) => (
      <span className="tabular-nums whitespace-nowrap text-xs text-[var(--text-secondary)]">
        {r.date}
      </span>
    ),
  },
  {
    key: "reference",
    header: "Ref",
    sortable: true,
    sortValue: (r) => r.reference,
    render: (r) => (
      <span className="font-mono whitespace-nowrap text-xs font-medium text-[var(--text-primary)]">
        {r.reference}
      </span>
    ),
  },
  {
    key: "description",
    header: "Description",
    render: (r) => (
      <p className="min-w-[160px] text-[13.5px] font-medium text-[var(--text-primary)] leading-snug">
        {r.description}
      </p>
    ),
  },
  {
    key: "status",
    header: "Status",
    sortable: true,
    sortValue: (r) => r.status,
    render: (r) => <StatusBadge status={r.status} />,
  },
  {
    key: "debit",
    header: "Debit",
    align: "right",
    sortable: true,
    sortValue: (r) => r.debit,
    render: (r) => <MoneyDisplay amount={r.debit} showZero={false} className="text-[13px] font-medium" />,
  },
  {
    key: "credit",
    header: "Credit",
    align: "right",
    sortable: true,
    sortValue: (r) => r.credit,
    render: (r) => <MoneyDisplay amount={r.credit} showZero={false} className="text-[13px] font-medium" />,
  },
];

function buildCalendarGrid(referenceDate: Date) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const today = referenceDate.getDate();

  const firstDayOfMonth = new Date(year, month, 1);
  // Monday-first index (0 = Mon, 6 = Sun)
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const cells: Array<{ day: number; muted: boolean; active?: boolean }> = [];
  for (let i = startOffset - 1; i >= 0; i--) {
    cells.push({ day: daysInPrevMonth - i, muted: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, muted: false, active: d === today });
  }
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    for (let d = 1; d <= 7 - remainder; d++) {
      cells.push({ day: d, muted: true });
    }
  }
  const label = referenceDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return { cells, label };
}

function mapJournalStatus(raw?: string): TransactionStatusType {
  const normalized = (raw ?? "draft").toLowerCase();
  if (normalized === "posted") return "posted";
  if (normalized === "paid") return "paid";
  if (normalized === "reconciled") return "reconciled";
  if (normalized === "pending" || normalized === "awaiting_approval" || normalized === "submitted") {
    return "awaiting_approval";
  }
  if (normalized === "void" || normalized === "voided" || normalized === "reversed") return "voided";
  if (normalized === "overdue") return "overdue";
  return "draft";
}

export function ExecutiveDashboard() {
  const { data: sessionData, isPending: sessionPending } = useSession();
  const activeCompanyId = useUiStore((s) => s.activeCompanyId);
  const [mounted, setMounted] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [liveSummary, setLiveSummary] = React.useState<LiveDashboardSummary | null>(null);
  const [recentJournals, setRecentJournals] = React.useState<LiveJournalRow[]>([]);
  const [hasCompany, setHasCompany] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!sessionData?.user) {
      setLiveSummary(null);
      setRecentJournals([]);
      setHasCompany(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetch("/api/organizations")
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const d = await res.json();
        const companies: Array<{ id: string; organizationId: string }> = d.companies ?? [];
        const selected = companies.find((c) => c.id === activeCompanyId) ?? companies[0];
        if (!selected?.id || !selected?.organizationId) {
          if (!cancelled) {
            setHasCompany(false);
            setLiveSummary(null);
            setRecentJournals([]);
          }
          return;
        }
        if (!cancelled) setHasCompany(true);

        const [sumRes, jrnRes] = await Promise.all([
          fetch(`/api/dashboard/summary?organizationId=${selected.organizationId}&companyId=${selected.id}`),
          fetch(`/api/accounting/journals?organizationId=${selected.organizationId}&companyId=${selected.id}`),
        ]);

        if (!cancelled && sumRes.ok) {
          setLiveSummary(await sumRes.json());
        }

        if (!cancelled && jrnRes.ok) {
          const jData = await jrnRes.json();
          const list = Array.isArray(jData) ? jData : jData.journals ?? jData.entries ?? [];
          const mapped: LiveJournalRow[] = list.slice(0, 10).map(
            (j: {
              id: string;
              entryDate?: string;
              date?: string;
              journalNumber?: string;
              reference?: string;
              description?: string;
              status?: string;
              totalDebit?: string | number;
              totalCredit?: string | number;
            }) => ({
              id: j.id,
              date: (j.entryDate ?? j.date ?? "").slice(0, 10),
              reference: j.journalNumber ?? j.reference ?? j.id.slice(0, 8),
              description: j.description ?? "Journal Entry",
              status: mapJournalStatus(j.status),
              debit: Number(j.totalDebit ?? 0),
              credit: Number(j.totalCredit ?? 0),
            })
          );
          setRecentJournals(mapped);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionData?.user, activeCompanyId]);

  const calendar = React.useMemo(() => {
    if (!mounted) return { cells: [], label: "Current Month" };
    return buildCalendarGrid(new Date());
  }, [mounted]);

  const isAuthenticated = Boolean(sessionData?.user);
  const displayName = liveSummary?.meta.companyName ?? (isAuthenticated ? "No company selected" : "Clean Database");
  const displayCurrency = liveSummary?.meta.currencyCode ?? "USD";
  const displayIncome = liveSummary ? Number(liveSummary.kpis.totalRevenue) : 0;
  const displayExpenses = liveSummary ? Number(liveSummary.kpis.totalExpenses) : 0;
  const displayNetProfit = liveSummary ? Number(liveSummary.kpis.netProfit) : 0;
  const displayCash = liveSummary ? Number(liveSummary.kpis.cashAndBankPosition) : 0;
  const displayAR = liveSummary ? Number(liveSummary.kpis.accountsReceivable) : 0;
  const displayAP = liveSummary ? Number(liveSummary.kpis.accountsPayable) : 0;

  const chartData = liveSummary
    ? liveSummary.monthlyTrend.map((m) => ({
        month: m.month,
        income: Number(m.revenue),
        expenses: Number(m.expenses),
        netProfit: Number(m.netProfit),
      }))
    : [];
  const hasTrendActivity = chartData.some((d) => d.income !== 0 || d.expenses !== 0 || d.netProfit !== 0);

  return (
    <PageContainer
      title="Dashboard"
      description={
        liveSummary
          ? `${displayName} · Base currency ${displayCurrency} · Live posted General Ledger`
          : isAuthenticated
            ? "Create or select a company to view live financial statements and ledger activity."
            : "Sign in to connect your organization and load live accounting data from Neon PostgreSQL."
      }
      actions={
        <>
          {liveSummary && <StatusBadge status="posted" />}
          <Link href="/accounting/journal-entries">
            <Button variant="secondary" size="sm">
              <FilePlus2 className="h-3.5 w-3.5" />
              New Journal
            </Button>
          </Link>
          <Link href="/sales/invoices">
            <Button variant="primary" size="sm">
              <Receipt className="h-3.5 w-3.5" />
              New Invoice
            </Button>
          </Link>
        </>
      }
    >
      {/* Live Status / Onboarding Strip */}
      {!sessionPending && (!isAuthenticated || !hasCompany) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4 shadow-[var(--shadow-sm)]">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]">
              <Building2 className="h-4 w-4" />
            </span>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {isAuthenticated ? "Set up your organization & company" : "Connect your workspace"}
              </p>
              <p className="text-[13px] text-[var(--text-secondary)]">
                {isAuthenticated
                  ? "No company is configured yet. Create an organization and company to start posting ledger entries."
                  : "All dashboard metrics, charts, and ledger tables load strictly from your live PostgreSQL database."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAuthenticated ? (
              <Link href="/admin/organizations">
                <Button variant="primary" size="sm">
                  Create Organization
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="outline" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link href="/register">
                  <Button variant="primary" size="sm">
                    Create Account
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4 KPI Stat Cards — Strictly Live Database Values */}
      <section aria-label="Financial Overview" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Income"
          value={displayIncome}
          currency={displayCurrency}
          deltaLabel={liveSummary ? "Fiscal YTD (Posted GL)" : "No posted entries"}
          sparklineData={
            hasTrendActivity ? chartData.map((d) => d.income) : undefined
          }
          accentColor="var(--brand-primary)"
          iconBgClass="bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
          icon={<ArrowUpRight className="h-4 w-4" />}
        />
        <StatCard
          title="Total Expenses"
          value={displayExpenses}
          currency={displayCurrency}
          deltaLabel={liveSummary ? "Fiscal YTD (Posted GL)" : "No posted entries"}
          sparklineData={
            hasTrendActivity ? chartData.map((d) => d.expenses) : undefined
          }
          accentColor="var(--brand-secondary)"
          iconBgClass="bg-[var(--brand-accent-soft)] text-[var(--brand-secondary)]"
          icon={<ArrowDownRight className="h-4 w-4" />}
        />
        <StatCard
          title="Net Profit"
          value={displayNetProfit}
          currency={displayCurrency}
          deltaLabel={liveSummary ? "Fiscal YTD Net" : "No posted entries"}
          deltaPositive={liveSummary && displayNetProfit !== 0 ? displayNetProfit > 0 : undefined}
          sparklineData={
            hasTrendActivity ? chartData.map((d) => d.netProfit) : undefined
          }
          accentColor="var(--chart-profit)"
          iconBgClass="bg-[var(--status-success-soft)] text-[var(--status-success)]"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          title="Cash & Bank Balance"
          value={displayCash}
          currency={displayCurrency}
          deltaLabel={liveSummary ? "Book Balance (Posted GL)" : "No bank balances"}
          accentColor="var(--brand-primary)"
          iconBgClass="bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]"
          icon={<Landmark className="h-4 w-4" />}
        />
      </section>

      {/* Middle Row: Smooth Gradient Area Chart + Quick Actions */}
      <section aria-label="Financial Analysis" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="space-y-0.5">
              <CardTitle>Financial Activity</CardTitle>
              <CardDescription>Revenue vs. Expenses & Net Profit ({displayCurrency})</CardDescription>
            </div>
            <FinancialPeriodSelector />
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              {mounted && hasTrendActivity ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-income)" stopOpacity={0.24} />
                        <stop offset="100%" stopColor="var(--chart-income)" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-expense)" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="var(--chart-expense)" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="month" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis
                      stroke="var(--text-secondary)"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--border-strong)",
                        borderRadius: "12px",
                        boxShadow: "var(--shadow-md)",
                        color: "var(--text-primary)",
                        fontSize: "12.5px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="Income"
                      stroke="var(--chart-income)"
                      fill="url(#incomeGrad)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      name="Expenses"
                      stroke="var(--chart-expense)"
                      fill="url(#expenseGrad)"
                      strokeWidth={1.75}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/50 px-6 text-center">
                  <BarChart3 className="mb-2.5 h-6 w-6 text-[var(--text-muted)]" />
                  <p className="text-sm font-semibold text-[var(--text-primary)]">No financial activity yet</p>
                  <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                    Post invoices, supplier bills, or journal entries to populate your monthly revenue and expense trend.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="space-y-0.5">
              <CardTitle>Quick Workflows</CardTitle>
              <CardDescription>Open balances & core accounting actions</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5">
              <p className="text-[13px] font-medium text-[var(--text-primary)]">Accounts Receivable</p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Open balance: <MoneyDisplay amount={displayAR} currency={displayCurrency} className="font-semibold" />
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5">
              <p className="text-[13px] font-medium text-[var(--text-primary)]">Accounts Payable</p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Open balance: <MoneyDisplay amount={displayAP} currency={displayCurrency} className="font-semibold" />
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Link href="/accounting/chart-of-accounts">
                <Button variant="secondary" size="sm" className="w-full justify-center">
                  Chart of Accounts
                </Button>
              </Link>
              <Link href="/banking/reconciliation">
                <Button variant="secondary" size="sm" className="w-full justify-center">
                  Reconcile Bank
                </Button>
              </Link>
              <Link href="/tax/returns">
                <Button variant="outline" size="sm" className="w-full justify-center">
                  VAT / GST Returns
                </Button>
              </Link>
              <Link href="/reports">
                <Button variant="outline" size="sm" className="w-full justify-center">
                  Financial Reports
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Bottom Row: Recent Ledger Activity + Fiscal Calendar & Account Summary */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="space-y-0.5">
              <CardTitle>Recent Ledger Activity</CardTitle>
              <CardDescription>Live double-entry journal postings from your database</CardDescription>
            </div>
            <Link href="/accounting/journal-entries">
              <Button variant="ghost" size="sm">
                View all
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            <DataTable
              data={recentJournals}
              columns={TX_COLUMNS}
              loading={loading}
              emptyTitle="No posted journals yet"
              emptyDescription="Create and post a journal entry, invoice, or supplier bill to see live ledger activity here."
              searchPlaceholder="Filter reference or description..."
              searchFilter={(r, q) =>
                r.reference.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
              }
              pageSize={5}
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          {/* Dynamic Current-Month Calendar */}
          <Card>
            <CardHeader>
              <div className="space-y-0.5">
                <CardTitle>Fiscal Calendar</CardTitle>
                <CardDescription>{calendar.label}</CardDescription>
              </div>
              <CalendarClock className="h-4 w-4 text-[var(--brand-primary)]" />
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--text-secondary)] mb-1.5">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
                {calendar.cells.map((cell, i) => (
                  <div
                    key={i}
                    className={`flex h-7 items-center justify-center rounded-full ${
                      cell.active
                        ? "bg-[var(--brand-primary)] font-semibold text-white shadow-sm"
                        : cell.muted
                          ? "text-[var(--text-muted)]"
                          : "font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <span>{cell.day}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Sub-Ledger Summary */}
          <Card>
            <CardHeader>
              <div className="space-y-0.5">
                <CardTitle>Sub-Ledger Summary</CardTitle>
                <CardDescription>Open receivable & payable balances ({displayCurrency})</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <FinancialSummaryCard
                label="Outstanding Invoices (A/R)"
                amount={displayAR}
                currency={displayCurrency}
                subtitle={liveSummary ? "Live posted AR balance" : "No open invoices"}
              />
              <FinancialSummaryCard
                label="Outstanding Bills (A/P)"
                amount={displayAP}
                currency={displayCurrency}
                subtitle={liveSummary ? "Live posted AP balance" : "No open bills"}
              />
            </CardContent>
          </Card>
        </div>
      </section>
    </PageContainer>
  );
}
