"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Settings2, Trash2 } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, Textarea, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface InvoiceItem {
  id: string;
  invoiceNumber: string | null;
  customerId: string;
  customerSnapshot: { displayName?: string } | null;
  issueDate: string;
  dueDate: string;
  currencyCode: string;
  status: string;
  total: string;
  outstandingBalance: string;
}

interface ContactOption {
  id: string;
  displayName: string;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  category: string;
}

interface DraftLine {
  description: string;
  quantity: string;
  unitPrice: string;
  incomeAccountId: string;
}

function mapInvoiceBadge(status: string): TransactionStatusType {
  if (status === "ISSUED") return "posted";
  if (status === "PAID") return "paid";
  if (status === "OVERDUE") return "overdue";
  if (status === "VOID") return "voided";
  return "draft";
}

export default function InvoicesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [invoices, setInvoices] = React.useState<InvoiceItem[]>([]);
  const [customers, setCustomers] = React.useState<ContactOption[]>([]);
  const [accounts, setAccounts] = React.useState<AccountOption[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  // Create invoice draft form
  const [showCreate, setShowCreate] = React.useState(false);
  const [customerId, setCustomerId] = React.useState("");
  const [issueDate, setIssueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [taxTreatment, setTaxTreatment] = React.useState<"EXCLUSIVE" | "INCLUSIVE" | "EXEMPT">("EXCLUSIVE");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<DraftLine[]>([
    { description: "", quantity: "1", unitPrice: "0.00", incomeAccountId: "" },
  ]);
  const [submitting, setSubmitting] = React.useState(false);

  // Sales settings quick panel
  const [showSettings, setShowSettings] = React.useState(false);
  const [defaultArAccountId, setDefaultArAccountId] = React.useState("");
  const [defaultSalesAccountId, setDefaultSalesAccountId] = React.useState("");
  const [defaultPaymentTermsDays, setDefaultPaymentTermsDays] = React.useState("30");
  const [invoicePrefix, setInvoicePrefix] = React.useState("INV-");

  const loadData = React.useCallback(async (orgId: string, compId: string, status = "") => {
    if (!orgId || !compId) return;
    setLoading(true);
    const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
    if (status) qs.set("status", status);

    const [invRes, custRes, accRes, setRes] = await Promise.all([
      fetch(`/api/sales/invoices?${qs.toString()}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=CUSTOMER&pageSize=100`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/sales/settings?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);

    if (invRes.ok) {
      const d = await invRes.json();
      setInvoices(d.invoices ?? []);
    }
    if (custRes.ok) {
      const d = await custRes.json();
      setCustomers(d.items ?? []);
    }
    if (accRes.ok) {
      const d = await accRes.json();
      setAccounts(d.accounts ?? []);
    }
    if (setRes.ok) {
      const d = await setRes.json();
      if (d.settings) {
        setDefaultArAccountId(d.settings.defaultArAccountId ?? "");
        setDefaultSalesAccountId(d.settings.defaultSalesAccountId ?? "");
        setDefaultPaymentTermsDays(String(d.settings.defaultPaymentTermsDays ?? 30));
        setInvoicePrefix(d.settings.invoicePrefix ?? "INV-");
      }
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

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const res = await fetch("/api/sales/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_settings",
        organizationId,
        companyId,
        defaultArAccountId: defaultArAccountId || null,
        defaultSalesAccountId: defaultSalesAccountId || null,
        defaultPaymentTermsDays: Number(defaultPaymentTermsDays) || 30,
        invoicePrefix: invoicePrefix.trim() || "INV-",
      }),
    });
    if (res.ok) {
      pushToast({ title: "Sales settings saved", variant: "success" });
      setShowSettings(false);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to save settings", variant: "error" });
    }
  }

  async function handleCreateDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !customerId) return;
    setSubmitting(true);
    const res = await fetch("/api/sales/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        customerId,
        issueDate,
        taxTreatment,
        notes: notes.trim() || null,
        lines: lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          incomeAccountId: l.incomeAccountId || defaultSalesAccountId,
        })),
      }),
    });
    setSubmitting(false);
    if (res.ok) {
      pushToast({ title: "Draft invoice created", variant: "success" });
      setShowCreate(false);
      setLines([{ description: "", quantity: "1", unitPrice: "0.00", incomeAccountId: "" }]);
      setNotes("");
      loadData(organizationId, companyId, statusFilter);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create invoice", variant: "error" });
    }
  }

  const incomeAccounts = accounts.filter((a) => a.category === "INCOME");
  const assetAccounts = accounts.filter((a) => a.category === "ASSET");

  const columns: ColumnDef<InvoiceItem>[] = [
    {
      key: "number",
      header: "Invoice #",
      sortable: true,
      sortValue: (r) => r.invoiceNumber ?? "DRAFT",
      render: (r) => (
        <Link
          href={`/sales/invoices/${r.id}`}
          className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline"
        >
          {r.invoiceNumber ?? `DRAFT-${r.id.slice(0, 6)}`}
        </Link>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      sortable: true,
      sortValue: (r) => r.customerSnapshot?.displayName ?? "",
      render: (r) => (
        <span className="font-medium text-[var(--text-primary)]">
          {r.customerSnapshot?.displayName ?? "Customer"}
        </span>
      ),
    },
    {
      key: "issueDate",
      header: "Issue Date",
      sortable: true,
      sortValue: (r) => r.issueDate,
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.issueDate}</span>,
    },
    {
      key: "dueDate",
      header: "Due Date",
      sortable: true,
      sortValue: (r) => r.dueDate,
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.dueDate}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={mapInvoiceBadge(r.status)} />,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      sortable: true,
      sortValue: (r) => Number(r.total),
      render: (r) => <MoneyDisplay amount={Number(r.total)} currency={r.currencyCode} />,
    },
    {
      key: "outstanding",
      header: "Outstanding",
      align: "right",
      sortable: true,
      sortValue: (r) => Number(r.outstandingBalance),
      render: (r) => <MoneyDisplay amount={Number(r.outstandingBalance)} currency={r.currencyCode} />,
    },
  ];

  return (
    <PageContainer
      title="Sales Invoices"
      description="Create, issue, and track customer invoices posted through the double-entry General Ledger."
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowSettings((v) => !v)}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            Sales Settings
          </Button>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New Draft Invoice
          </Button>
        </div>
      }
    >
      {showSettings && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Company Sales Settings</CardTitle>
            <CardDescription>
              Configure default AR control account, sales revenue account, payment terms, and sequential invoice prefix.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Select
                label="Default A/R Control Account"
                value={defaultArAccountId}
                onChange={(e) => setDefaultArAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select Asset Account..." },
                  ...assetAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <Select
                label="Default Sales Income Account"
                value={defaultSalesAccountId}
                onChange={(e) => setDefaultSalesAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select Income Account..." },
                  ...incomeAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <TextInput
                label="Default Payment Terms (Days)"
                type="number"
                value={defaultPaymentTermsDays}
                onChange={(e) => setDefaultPaymentTermsDays(e.target.value)}
              />
              <TextInput
                label="Invoice Prefix"
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value)}
              />
              <div className="flex items-end gap-2 md:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm">
                  Save Settings
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowSettings(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>New Draft Invoice</CardTitle>
            <CardDescription>
              Drafts receive a sequential invoice number and post to the General Ledger only upon issuance.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateDraft} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <Select
                  label="Customer"
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  options={[
                    { value: "", label: "Select customer..." },
                    ...customers.map((c) => ({ value: c.id, label: c.displayName })),
                  ]}
                />
                <TextInput
                  label="Issue Date"
                  type="date"
                  required
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
                <Select
                  label="Tax Treatment"
                  value={taxTreatment}
                  onChange={(e) => setTaxTreatment(e.target.value as "EXCLUSIVE" | "INCLUSIVE" | "EXEMPT")}
                  options={[
                    { value: "EXCLUSIVE", label: "Tax Exclusive" },
                    { value: "INCLUSIVE", label: "Tax Inclusive" },
                    { value: "EXEMPT", label: "Tax Exempt" },
                  ]}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Line Items
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        { description: "", quantity: "1", unitPrice: "0.00", incomeAccountId: defaultSalesAccountId },
                      ])
                    }
                  >
                    <Plus className="mr-1 h-3 w-3" /> Add Line
                  </Button>
                </div>
                {lines.map((line, idx) => (
                  <div key={idx} className="grid gap-3 rounded-lg border border-[var(--border-subtle)] p-3 md:grid-cols-12">
                    <div className="md:col-span-4">
                      <TextInput
                        label="Description"
                        required
                        value={line.description}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, description: e.target.value } : item))
                          )
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <TextInput
                        label="Qty"
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, quantity: e.target.value } : item))
                          )
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <TextInput
                        label="Unit Price"
                        required
                        value={line.unitPrice}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, unitPrice: e.target.value } : item))
                          )
                        }
                      />
                    </div>
                    <div className="md:col-span-3">
                      <Select
                        label="Income Account"
                        required
                        value={line.incomeAccountId || defaultSalesAccountId}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, incomeAccountId: e.target.value } : item))
                          )
                        }
                        options={[
                          { value: "", label: "Select account..." },
                          ...incomeAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                        ]}
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-1">
                      {lines.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove line"
                        >
                          <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <Textarea
                label="Notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional invoice notes..."
              />

              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={submitting}>
                  {submitting ? "Creating..." : "Create Draft Invoice"}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="mb-4 flex items-center gap-3">
        <Select
          label="Status Filter"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            loadData(organizationId, companyId, e.target.value);
          }}
          options={[
            { value: "", label: "All Statuses" },
            { value: "DRAFT", label: "Draft" },
            { value: "ISSUED", label: "Issued" },
            { value: "PARTIALLY_PAID", label: "Partially Paid" },
            { value: "PAID", label: "Paid" },
            { value: "VOID", label: "Void" },
          ]}
        />
      </div>

      <DataTable
        data={invoices}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search invoice # or customer..."
        searchFilter={(r, q) =>
          (r.invoiceNumber ?? "").toLowerCase().includes(q) ||
          (r.customerSnapshot?.displayName ?? "").toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
