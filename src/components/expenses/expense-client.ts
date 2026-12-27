"use client";

import * as React from "react";

export interface ExpenseTenant {
  organizationId: string;
  companyId: string;
}

/**
 * Resolves the active organization/company for Expense Management workspaces,
 * following the same /api/organizations pattern used across existing modules.
 */
export function useExpenseTenant(onReady?: (t: ExpenseTenant) => void) {
  const [tenant, setTenant] = React.useState<ExpenseTenant | null>(null);
  const readyRef = React.useRef(onReady);
  readyRef.current = onReady;

  React.useEffect(() => {
    let cancelled = false;
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok || cancelled) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        const t = { organizationId: org.id, companyId: comp.id };
        setTenant(t);
        readyRef.current?.(t);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return tenant;
}

export function claimStatusBadge(
  status: string
): "posted" | "paid" | "reconciled" | "awaiting_approval" | "draft" | "overdue" | "voided" {
  switch (status) {
    case "REIMBURSED":
    case "CLOSED":
    case "SETTLED":
      return "paid";
    case "POSTED":
    case "REIMBURSEMENT_PENDING":
    case "APPROVED":
    case "PARTIALLY_APPROVED":
    case "DISBURSED":
    case "PARTIALLY_SETTLED":
      return "posted";
    case "SUBMITTED":
    case "MANAGER_REVIEW":
    case "FINANCE_REVIEW":
    case "DISBURSEMENT_PENDING":
      return "awaiting_approval";
    case "REJECTED":
      return "overdue";
    case "CANCELLED":
    case "REVERSED":
      return "voided";
    default:
      return "draft";
  }
}

export function newIdempotencyKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
