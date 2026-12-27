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

interface BillItem {
  id: string;
  billNumber: string | null;
  supplierInvoiceNumber: string | null;
  supplierSnapshot: { displayName?: string } | null;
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
  expenseAccountId: string;
}

function mapBillBadge(status: string): TransactionStatusType {
  if (status === "ISSUED" || status === "PARTIALLY_PAID") return "posted";
  if (status === "PAID") return "paid";
  if (status === "VOID") return "voided";
  return "draft";
}

export default function SupplierBillsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [bills, setBills] = React.useState<BillItem[]>([]);
  const [suppliers, setSuppliers] = React.useState<ContactOption[]>([]);
  const [accounts, setAccounts] = React.useState<AccountOption[]>([]);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  // Create draft bill form
  const [showCreate, setShowCreate] = React.useState(false);
  const [supplierId, setSupplierId] = React.useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = React.useState("");
  const [issueDate, setIssueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [taxTreatment, setTaxTreatment] = React.useState<"EXCLUSIVE" | "INCLUSIVE" | "EXEMPT">("EXCLUSIVE");
  const [notes, setNotes] = React.useState("");
  const [lines, setLines] = React.useState<DraftLine[]>([
    { description: "", quantity: "1", unitPrice: "0.00", expenseAccountId: "" },
  ]);
  const [submitting, setSubmitting] = React.useState(false);

  // Purchase settings quick panel
  const [showSettings, setShowSettings] = React.useState(false);
  const [defaultApAccountId, setDefaultApAccountId] = React.useState("");
  const [defaultExpenseAccountId, setDefaultExpenseAccountId] = React.useState("");
  const [defaultPaymentTermsDays, setDefaultPaymentTermsDays] = React.useState("30");
  const [billPrefix, setBillPrefix] = React.useState("BILL-");

  const loadData = React.useCallback(async (orgId: string, compId: string, status = "") => {
    if (!orgId || !compId) return;
    setLoading(true);
    const qs = new URLSearchParams({ organizationId: orgId, companyId: compId });
    if (status) qs.set("status", status);

    const [billRes, supRes, accRes, setRes] = await Promise.all([
      fetch(`/api/purchases/bills?${qs.toString()}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=SUPPLIER&pageSize=100`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/purchases/settings?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);

    if (billRes.ok) setBills((await billRes.json()).bills ?? []);
    if (supRes.ok) setSuppliers((await supRes.json()).items ?? []);
    if (accRes.ok) setAccounts((await accRes.json()).accounts ?? []);
    if (setRes.ok) {
      const s = (await setRes.json()).settings;
      if (s) {
        setDefaultApAccountId(s.defaultApAccountId ?? "");
        setDefaultExpenseAccountId(s.defaultExpenseAccountId ?? "");
        setDefaultPaymentTermsDays(String(s.defaultPaymentTermsDays ?? 30));
        setBillPrefix(s.billPrefix ?? "BILL-");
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
    const res = await fetch("/api/purchases/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_settings",
        organizationId,
        companyId,
        defaultApAccountId: defaultApAccountId || null,
        defaultExpenseAccountId: defaultExpenseAccountId || null,
        defaultPaymentTermsDays: Number(defaultPaymentTermsDays) || 30,
        billPrefix: billPrefix.trim() || "BILL-",
      }),
    });
    if (res.ok) {
      pushToast({ title: "Purchase settings saved", variant: "success" });
      setShowSettings(false);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to save settings", variant: "error" });
    }
  }

  async function handleCreateDraft(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch("/api/purchases/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        supplierId,
        supplierInvoiceNumber: supplierInvoiceNumber.trim() || null,
        issueDate,
        taxTreatment,
        notes: notes.trim() || null,
        lines: lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          expenseAccountId: l.expenseAccountId || defaultExpenseAccountId,
        })),
      }),
    });
    setSubmitting(false);
    if (res.ok) {
      pushToast({ title: "Draft supplier bill created", variant: "success" });
      setShowCreate(false);
      setSupplierInvoiceNumber("");
      setLines([{ description: "", quantity: "1", unitPrice: "0.00", expenseAccountId: "" }]);
      setNotes("");
      loadData(organizationId, companyId, statusFilter);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create bill", variant: "error" });
    }
  }

  const liabilityAccounts = accounts.filter((a) => a.category === "LIABILITY");
  const expenseOrAssetAccounts = accounts.filter((a) => a.category === "EXPENSE" || a.category === "ASSET");

  const columns: ColumnDef<BillItem>[] = [
    {
      key: "number",
      header: "Bill #",
      sortable: true,
      sortValue: (r) => r.billNumber ?? "DRAFT",
      render: (r) => (
        <Link
          href={`/purchases/bills/${r.id}`}
          className="font-mono text-xs font-semibold text-[var(--accent-primary)] hover:underline"
        >
          {r.billNumber ?? `DRAFT-${r.id.slice(0, 6)}`}
        </Link>
      ),
    },
    {
      key: "supplier",
      header: "Supplier",
      render: (r) => (
        <div>
          <span className="font-medium text-[var(--text-primary)]">{r.supplierSnapshot?.displayName ?? "Supplier"}</span>
          {r.supplierInvoiceNumber && (
            <span className="ml-2 font-mono text-[11px] text-[var(--text-secondary)]">Ref: {r.supplierInvoiceNumber}</span>
          )}
        </div>
      ),
    },
    {
      key: "dueDate",
      header: "Due Date",
      render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.dueDate}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={mapBillBadge(r.status)} />,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.total)} currency={r.currencyCode} />,
    },
    {
      key: "outstanding",
      header: "Outstanding",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.outstandingBalance)} currency={r.currencyCode} />,
    },
  ];

  return (
    <PageContainer
      title="Supplier Bills"
      description="Create, issue, and track supplier bills posted through the double-entry General Ledger."
      actions={
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowSettings((v) => !v)}>
            <Settings2 className="mr-1.5 h-3.5 w-3.5" />
            Purchase Settings
          </Button>
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New Draft Bill
          </Button>
        </div>
      }
    >
      {showSettings && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Company Purchase Settings</CardTitle>
            <CardDescription>Configure default AP control account, expense account, terms, and bill numbering prefix.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSettings} className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Select
                label="Default A/P Control Account"
                value={defaultApAccountId}
                onChange={(e) => setDefaultApAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select Liability Account..." },
                  ...liabilityAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <Select
                label="Default Expense Account"
                value={defaultExpenseAccountId}
                onChange={(e) => setDefaultExpenseAccountId(e.target.value)}
                options={[
                  { value: "", label: "Select Expense/Asset Account..." },
                  ...expenseOrAssetAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                ]}
              />
              <TextInput
                label="Default Payment Terms (Days)"
                type="number"
                value={defaultPaymentTermsDays}
                onChange={(e) => setDefaultPaymentTermsDays(e.target.value)}
              />
              <TextInput label="Bill Prefix" value={billPrefix} onChange={(e) => setBillPrefix(e.target.value)} />
              <div className="flex items-end gap-2 md:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm">Save Settings</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowSettings(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>New Draft Supplier Bill</CardTitle>
            <CardDescription>Drafts do not post to the General Ledger until explicitly issued.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateDraft} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-4">
                <Select
                  label="Supplier"
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  options={[{ value: "", label: "Select supplier..." }, ...suppliers.map((s) => ({ value: s.id, label: s.displayName }))]}
                />
                <TextInput
                  label="Supplier Invoice Ref"
                  value={supplierInvoiceNumber}
                  onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                  placeholder="e.g., SUP-INV-884"
                />
                <TextInput label="Issue Date" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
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
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">Line Items</span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        { description: "", quantity: "1", unitPrice: "0.00", expenseAccountId: defaultExpenseAccountId },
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
                          setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)))
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <TextInput
                        label="Qty"
                        required
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))
                        }
                      />
                    </div>
                    <div className="md:col-span-2">
                      <TextInput
                        label="Unit Price"
                        required
                        value={line.unitPrice}
                        onChange={(e) =>
                          setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, unitPrice: e.target.value } : it)))
                        }
                      />
                    </div>
                    <div className="md:col-span-3">
                      <Select
                        label="Expense / Asset Account"
                        required
                        value={line.expenseAccountId || defaultExpenseAccountId}
                        onChange={(e) =>
                          setLines((prev) => prev.map((it, i) => (i === idx ? { ...it, expenseAccountId: e.target.value } : it)))
                        }
                        options={[
                          { value: "", label: "Select account..." },
                          ...expenseOrAssetAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` })),
                        ]}
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-1">
                      {lines.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                          <Trash2 className="h-4 w-4 text-[var(--danger)]" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={submitting}>{submitting ? "Creating..." : "Create Draft Bill"}</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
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
        data={bills}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search bill #, supplier, or reference..."
        searchFilter={(r, q) =>
          (r.billNumber ?? "").toLowerCase().includes(q) ||
          (r.supplierInvoiceNumber ?? "").toLowerCase().includes(q) ||
          (r.supplierSnapshot?.displayName ?? "").toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
