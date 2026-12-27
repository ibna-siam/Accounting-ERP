import * as React from "react";

export type TransactionStatusType =
  | "posted"
  | "paid"
  | "reconciled"
  | "awaiting_approval"
  | "draft"
  | "overdue"
  | "voided";

const STATUS_META: Record<
  TransactionStatusType,
  { label: string; classes: string; dot: string }
> = {
  posted: {
    label: "Posted",
    classes: "bg-[var(--status-info-soft)] text-[var(--status-info)] border border-[var(--status-info)]/20",
    dot: "bg-[var(--status-info)]",
  },
  paid: {
    label: "Paid",
    classes: "bg-[var(--status-success-soft)] text-[var(--status-success)] border border-[var(--status-success)]/20",
    dot: "bg-[var(--status-success)]",
  },
  reconciled: {
    label: "Reconciled",
    classes: "bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] border border-[var(--brand-primary)]/20",
    dot: "bg-[var(--brand-primary)]",
  },
  awaiting_approval: {
    label: "Awaiting Approval",
    classes: "bg-[var(--status-warning-soft)] text-[var(--status-warning)] border border-[var(--status-warning)]/25",
    dot: "bg-[var(--status-warning)]",
  },
  draft: {
    label: "Draft",
    classes: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-strong)]/60",
    dot: "bg-[var(--text-muted)]",
  },
  overdue: {
    label: "Overdue",
    classes: "bg-[var(--status-danger-soft)] text-[var(--status-danger)] border border-[var(--status-danger)]/20",
    dot: "bg-[var(--status-danger)]",
  },
  voided: {
    label: "Voided",
    classes: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)] line-through",
    dot: "bg-[var(--text-muted)]",
  },
};

export function StatusBadge({
  status,
  className = "",
}: {
  status: TransactionStatusType;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tracking-[0.01em] ${meta.classes} ${className}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
      <span>{meta.label}</span>
    </span>
  );
}
