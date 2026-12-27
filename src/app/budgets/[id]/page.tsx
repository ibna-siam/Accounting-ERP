"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Copy, Download, Send, Upload } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Textarea, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface BudgetDetail {
  id: string;
  budgetCode: string;
  name: string;
  fiscalYear: number;
  startDate: string;
  endDate: string;
  scenario: string;
  versionNumber: number;
  status: string;
  currencyCode: string;
  totalBudgetAmount: string;
  lines: Array<{
    id: string;
    accountId: string;
    accountCode: string;
    accountName: string;
    periodKey: string;
    department: string;
    budgetAmount: string;
    allocationMethod: string;
  }>;
}

interface CoaOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

export default function BudgetDetailPage() {
  const params = useParams<{ id: string }>();
  const budgetId = params?.id ?? "";
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [budget, setBudget] = React.useState<BudgetDetail | null>(null);
  const [accounts, setAccounts] = React.useState<CoaOption[]>([]);

  const [allocAccountId, setAllocAccountId] = React.useState("");
  const [annualAmount, setAnnualAmount] = React.useState("0.00");
  const [csvText, setCsvText] = React.useState("");
  const [showCsv, setShowCsv] = React.useState(false);

  const loadDetail = React.useCallback(async (orgId: string, compId: string) => {
    const [bRes, aRes] = await Promise.all([
      fetch(`/api/budgets/${budgetId}?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (bRes.ok) setBudget((await bRes.json()).budget);
    if (aRes.ok) setAccounts((await aRes.json()).accounts ?? []);
  }, [budgetId]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadDetail(org.id, comp.id);
      }
    });
  }, [loadDetail]);

  async function runAction(payload: Record<string, unknown>, successMsg: string) {
    const res = await fetch(`/api/budgets/${budgetId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, companyId, ...payload }),
    });
    if (res.ok) {
      pushToast({ title: successMsg, variant: "success" });
      loadDetail(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Action failed", variant: "error" });
    }
  }

  if (!budget) {
    return (
      <PageContainer title="Budget Detail" description="Loading budget...">
        <Card><CardContent className="py-10 text-center text-xs text-[var(--text-secondary)]">Loading...</CardContent></Card>
      </PageContainer>
    );
  }

  const isEditable = budget.status === "DRAFT" || budget.status === "REJECTED";
  const pnlAccounts = accounts.filter((a) => a.category === "INCOME" || a.category === "EXPENSE");

  return (
    <PageContainer
      title={`${budget.budgetCode} — ${budget.name}`}
      description={`FY ${budget.fiscalYear} • ${budget.scenario} v${budget.versionNumber} • Total: ${budget.currencyCode} ${Number(budget.totalBudgetAmount).toFixed(2)}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/budgets"><Button variant="ghost" size="sm"><ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back</Button></Link>
          <StatusBadge status={budget.status === "PUBLISHED" ? "posted" : budget.status === "APPROVED" ? "reconciled" : "draft"} />
          {budget.status === "DRAFT" && (
            <Button size="sm" onClick={() => runAction({ action: "submit" }, "Budget submitted for approval")}>
              <Send className="mr-1.5 h-3.5 w-3.5" /> Submit for review
            </Button>
          )}
          {budget.status === "SUBMITTED" && (
            <Button size="sm" onClick={() => runAction({ action: "approve" }, "Budget approved")}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve
            </Button>
          )}
          {budget.status === "APPROVED" && (
            <Button size="sm" onClick={() => runAction({ action: "publish" }, "Budget published for live controls")}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Publish
            </Button>
          )}
          {budget.status === "PUBLISHED" && (
            <Button size="sm" variant="secondary" onClick={() => runAction({ action: "revise", revisionReason: "Mid-year budget revision" }, "Created v" + (budget.versionNumber + 1) + " draft revision")}>
              <Copy className="mr-1.5 h-3.5 w-3.5" /> Create Revision
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              window.open(`/api/budgets/export?organizationId=${organizationId}&companyId=${companyId}&budgetId=${budget.id}&mode=lines`, "_blank")
            }
          >
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>
      }
    >
      {isEditable && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Allocate Annual Account Budget Across 12 Months</CardTitle>
            <CardDescription>Deterministic equal monthly allocation with exact rounding reconciliation in month 12.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1">
                <Select
                  label="Account (Income / Expense)"
                  value={allocAccountId}
                  onChange={(e) => setAllocAccountId(e.target.value)}
                  options={[{ value: "", label: "Select account..." }, ...pnlAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))]}
                />
              </div>
              <div className="w-40">
                <TextInput label="Annual Amount" value={annualAmount} onChange={(e) => setAnnualAmount(e.target.value)} />
              </div>
              <Button
                size="sm"
                disabled={!allocAccountId}
                onClick={() =>
                  runAction(
                    { action: "allocate", accountId: allocAccountId, annualAmount, method: "EQUAL" },
                    "Allocated annual budget equally across 12 months"
                  )
                }
              >
                Allocate Equally
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setShowCsv((v) => !v)}>
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Import CSV
              </Button>
            </div>

            {showCsv && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <Textarea
                  label="CSV Lines (AccountCode,Period,Amount,Department,Notes)"
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={"AccountCode,Period,Amount,Department,Notes\n6000,2026-01,2500.00,Operations,Office Rent"}
                />
                <Button
                  size="sm"
                  disabled={!csvText.trim()}
                  onClick={() => runAction({ action: "import_csv", csvText }, "CSV budget lines imported")}
                >
                  Import CSV Lines
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Budget Lines ({budget.lines.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {budget.lines.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-secondary)]">No budget lines added yet. Use the allocator or CSV import above.</p>
          ) : (
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left uppercase text-[var(--text-secondary)]">
                    <th className="py-2">Account</th>
                    <th className="py-2">Period</th>
                    <th className="py-2">Department</th>
                    <th className="py-2">Method</th>
                    <th className="py-2 text-right">Budgeted Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {budget.lines.map((l) => (
                    <tr key={l.id} className="border-b border-[var(--border-subtle)]/50">
                      <td className="py-1.5 font-medium"><span className="font-mono text-[var(--text-secondary)]">{l.accountCode}</span> {l.accountName}</td>
                      <td className="py-1.5 font-mono">{l.periodKey}</td>
                      <td className="py-1.5 text-[var(--text-secondary)]">{l.department || "—"}</td>
                      <td className="py-1.5 text-[var(--text-secondary)]">{l.allocationMethod}</td>
                      <td className="py-1.5 text-right font-semibold"><MoneyDisplay amount={Number(l.budgetAmount)} currency={budget.currencyCode} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
