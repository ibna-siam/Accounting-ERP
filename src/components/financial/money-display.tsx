"use client";

import * as React from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/form-controls";
import { FinancialPeriod, useUiStore } from "@/lib/stores/ui-store";

export function MoneyDisplay({
  amount,
  currency = "USD",
  showZero = true,
  className = "",
}: {
  amount: number;
  currency?: string;
  showZero?: boolean;
  className?: string;
}) {
  if (!showZero && amount === 0) {
    return <span className={`tabular-nums text-[var(--text-muted)] whitespace-nowrap ${className}`}>—</span>;
  }

  const isNegative = amount < 0;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));

  return (
    <span
      className={`tabular-nums whitespace-nowrap ${isNegative ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]"} ${className}`}
    >
      {isNegative ? `(${formatted})` : formatted}
    </span>
  );
}

export function DebitCreditDisplay({
  debit,
  credit,
  currency = "USD",
}: {
  debit: number;
  credit: number;
  currency?: string;
}) {
  return (
    <div className="flex items-center justify-end gap-5 text-xs">
      <div className="text-right">
        <span className="block text-[10px] font-medium text-[var(--text-muted)]">Debit</span>
        <MoneyDisplay amount={debit} currency={currency} showZero={false} className="font-medium" />
      </div>
      <div className="text-right">
        <span className="block text-[10px] font-medium text-[var(--text-muted)]">Credit</span>
        <MoneyDisplay amount={credit} currency={currency} showZero={false} className="font-medium" />
      </div>
    </div>
  );
}

export function CurrencySelector({
  value,
  onChange,
  label = "Currency",
}: {
  value: string;
  onChange: (val: string) => void;
  label?: string;
}) {
  return (
    <Select
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[
        { value: "USD", label: "USD — US Dollar ($)" },
        { value: "GBP", label: "GBP — British Pound (£)" },
        { value: "EUR", label: "EUR — Euro (€)" },
        { value: "AUD", label: "AUD — Australian Dollar (A$)" },
      ]}
    />
  );
}

export function AccountSelector({
  value,
  onChange,
  label = "Account",
}: {
  value: string;
  onChange: (val: string) => void;
  label?: string;
}) {
  return (
    <Select
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[
        { value: "1010", label: "1010 · Operating Checking (Asset)" },
        { value: "1200", label: "1200 · Accounts Receivable (Control)" },
        { value: "2000", label: "2000 · Accounts Payable (Control)" },
        { value: "4000", label: "4000 · Advisory Revenue (Revenue)" },
        { value: "6410", label: "6410 · Hosting & Infrastructure (Expense)" },
      ]}
    />
  );
}

export function FinancialPeriodSelector() {
  const period = useUiStore((s) => s.financialPeriod);
  const setPeriod = useUiStore((s) => s.setFinancialPeriod);

  return (
    <Select
      aria-label="Financial Period"
      value={period}
      onChange={(e) => setPeriod(e.target.value as FinancialPeriod)}
      className="h-8 py-1 text-xs font-medium"
      options={[
        { value: "this_month", label: "Dec 2026 (Current Month)" },
        { value: "this_quarter", label: "Q4 2026 (Oct – Dec)" },
        { value: "ytd", label: "FY 2026 (Year to Date)" },
        { value: "last_fy", label: "FY 2025 (Prior Year)" },
      ]}
    />
  );
}

export function StatCard({
  title,
  value,
  currency = "USD",
  deltaLabel,
  deltaPositive,
  icon,
  sparklineData,
  accentColor = "var(--brand-primary)",
  iconBgClass = "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)]",
}: {
  title: string;
  value: number;
  currency?: string;
  deltaLabel: string;
  deltaPositive?: boolean;
  icon?: React.ReactNode;
  sparklineData?: number[];
  accentColor?: string;
  iconBgClass?: string;
}) {
  const gradId = React.useId();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const chartPoints = React.useMemo(
    () => (sparklineData && sparklineData.length > 1 ? sparklineData.map((v, idx) => ({ idx, v })) : []),
    [sparklineData]
  );

  return (
    <Card className="hover:shadow-[var(--shadow-md)]">
      <CardContent className="p-5">
        {/* Top Row: Icon + Title */}
        <div className="flex items-center gap-2.5">
          {icon && (
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] ${iconBgClass}`}
            >
              {icon}
            </span>
          )}
          <span className="text-[13px] font-medium text-[var(--text-secondary)]">{title}</span>
        </div>

        {/* Middle Row: Clean Metric Value */}
        <div className="mt-3.5 text-[26px] font-semibold tracking-[-0.025em] leading-none">
          <MoneyDisplay amount={value} currency={currency} />
        </div>

        {/* Bottom Row: Delta + Non-overlapping Sparkline */}
        <div className="mt-3 flex items-end justify-between gap-2">
          <p
            className={`text-xs font-medium leading-snug ${
              deltaPositive === undefined
                ? "text-[var(--text-secondary)]"
                : deltaPositive
                  ? "text-[var(--status-success)]"
                  : "text-[var(--status-danger)]"
            }`}
          >
            {deltaLabel}
          </p>

          {chartPoints.length > 1 && (
            <div className="h-8 w-16 shrink-0">
              {mounted && (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={chartPoints} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={accentColor} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={accentColor} stopOpacity={0.03} />
                      </linearGradient>
                    </defs>
                    <Area
                      type="monotone"
                      dataKey="v"
                      stroke={accentColor}
                      strokeWidth={2}
                      fill={`url(#${gradId})`}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function FinancialSummaryCard({
  label,
  amount,
  currency = "USD",
  subtitle,
}: {
  label: string;
  amount: number;
  currency?: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-[var(--text-primary)]">{label}</p>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
      </div>
      <div className="text-sm font-semibold">
        <MoneyDisplay amount={amount} currency={currency} />
      </div>
    </div>
  );
}
