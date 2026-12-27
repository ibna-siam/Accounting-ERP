"use client";

import * as React from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface CreditNoteRow {
  id: string;
  creditNoteNumber: string | null;
  originalInvoiceId: string;
  issueDate: string;
  currencyCode: string;
  reason: string;
  status: string;
  total: string;
  journalEntryId: string | null;
}

interface IssuedInvoiceOption {
  id: string;
  invoiceNumber: string | null;
  outstandingBalance: string;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

function mapBadge(status: string): TransactionStatusType {
  if (status === "ISSUED") return "posted";
  if (status === "VOID") return "voided";
  return "draft";
}

export default function CreditNotesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [creditNotes, setCreditNotes] = React.useState<CreditNoteRow[]>([]);
  const [issuedInvoices, setIssuedInvoices] = React.useState<IssuedInvoiceOption[]>([]);
  const [incomeAccounts, setIncomeAccounts] = React.useState<AccountOption[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [originalInvoiceId, setOriginalInvoiceId] = React.useState("");
  const [issueDate, setIssueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [reason, setReason] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [unitPrice, setUnitPrice] = React.useState("0.00");
  const [incomeAccountId, setIncomeAccountId] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [cnRes, invRes, accRes] = await Promise.all([
      fetch(`/api/sales/credit-notes?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/sales/invoices?organizationId=${orgId}&companyId=${compId}&status=ISSUED`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (cnRes.ok) {
      const d = await cnRes.json();
      setCreditNotes(d.creditNotes ?? []);
    }
    if (invRes.ok) {
      const d = await invRes.json();
      setIssuedInvoices(d.invoices ?? []);
    }
    if (accRes.ok) {
      const d = await accRes.json();
      setIncomeAccounts((d.accounts ?? []).filter((a: AccountOption) => a.category === "INCOME"));
    }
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
        loadData(org.id, comp.id);
      }
    });
  }, [loadData]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/sales/credit-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        organizationId,
        companyId,
        originalInvoiceId,
        issueDate,
        reason,
        lines: [{ description, quantity: "1", unitPrice, incomeAccountId }],
      }),
    });
    if (res.ok) {
      pushToast({ title: "Draft credit note created", variant: "success" });
      setShowCreate(false);
      setReason("");
      setDescription("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create credit note", variant: "error" });
    }
  }

  async function handleIssue(creditNoteId: string) {
    const res = await fetch("/api/sales/credit-notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "issue",
        organizationId,
        companyId,
        creditNoteId,
        idempotencyKey: `ui-cn-issue-${creditNoteId}`,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Credit note issued and posted to GL", variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to issue credit note", variant: "error" });
    }
  }

  const columns: ColumnDef<CreditNoteRow>[] = [
    {
      key: "number",
      header: "Credit Note #",
      render: (r) => <span className="font-mono text-xs font-semibold">{r.creditNoteNumber ?? "DRAFT"}</span>,
    },
    {
      key: "issueDate",
      header: "Issue Date",
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.issueDate}</span>,
    },
    {
      key: "reason",
      header: "Reason",
      render: (r) => <span className="text-sm text-[var(--text-primary)]">{r.reason}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={mapBadge(r.status)} />,
    },
    {
      key: "total",
      header: "Credit Total",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.total)} currency={r.currencyCode} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) =>
        r.status === "DRAFT" ? (
          <Button size="sm" onClick={() => handleIssue(r.id)}>
            <CheckCircle2 className="mr-1 h-3 w-3" /> Issue & Post
          </Button>
        ) : (
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {r.journalEntryId ? `GL ${r.journalEntryId.slice(0, 8)}…` : "—"}
          </span>
        ),
    },
  ];

  return (
    <PageContainer
      title="Credit Notes"
      description="Issue balanced credit adjustments against posted invoices via AccountingPostingService."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> New Credit Note
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Create Draft Credit Note</CardTitle>
            <CardDescription>Credit notes cannot exceed the original invoice&apos;s remaining outstanding balance.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <Select
                label="Original Issued Invoice"
                required
                value={originalInvoiceId}
                onChange={(e) => setOriginalInvoiceId(e.target.value)}
                options={[
                  { value: "", label: "Select issued invoice..." },
                  ...issuedInvoices.map((inv) => ({
                    value: inv.id,
                    label: `${inv.invoiceNumber ?? inv.id.slice(0, 8)} (Bal: ${Number(inv.outstandingBalance).toFixed(2)})`,
                  })),
                ]}
              />
              <TextInput label="Issue Date" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              <TextInput label="Reason" required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g., Billing adjustment" />
              <TextInput label="Line Description" required value={description} onChange={(e) => setDescription(e.target.value)} />
              <TextInput label="Credit Amount" required value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              <Select
                label="Income Account"
                required
                value={incomeAccountId}
                onChange={(e) => setIncomeAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select income account..." },
                  ...incomeAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <div className="flex items-end gap-2 md:col-span-3">
                <Button type="submit" size="sm">Create Draft Credit Note</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={creditNotes}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search credit note # or reason..."
        searchFilter={(r, q) =>
          (r.creditNoteNumber ?? "").toLowerCase().includes(q) || r.reason.toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
