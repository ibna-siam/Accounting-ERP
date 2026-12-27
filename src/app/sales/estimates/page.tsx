"use client";

import * as React from "react";
import { ArrowRightCircle, Check, Plus, Send } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface EstimateRow {
  id: string;
  estimateNumber: string;
  customerSnapshot: { displayName?: string } | null;
  issueDate: string;
  expiryDate: string;
  currencyCode: string;
  status: string;
  total: string;
  convertedInvoiceId: string | null;
}

interface OptionItem {
  id: string;
  label: string;
}

function mapEstBadge(status: string): TransactionStatusType {
  if (status === "ACCEPTED" || status === "CONVERTED") return "paid";
  if (status === "SENT") return "posted";
  if (status === "DECLINED" || status === "EXPIRED") return "voided";
  return "draft";
}

export default function EstimatesPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [estimates, setEstimates] = React.useState<EstimateRow[]>([]);
  const [customers, setCustomers] = React.useState<OptionItem[]>([]);
  const [incomeAccounts, setIncomeAccounts] = React.useState<OptionItem[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [customerId, setCustomerId] = React.useState("");
  const [issueDate, setIssueDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = React.useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [description, setDescription] = React.useState("");
  const [quantity, setQuantity] = React.useState("1");
  const [unitPrice, setUnitPrice] = React.useState("0.00");
  const [incomeAccountId, setIncomeAccountId] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [estRes, custRes, accRes] = await Promise.all([
      fetch(`/api/sales/estimates?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=CUSTOMER&pageSize=100`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (estRes.ok) {
      const d = await estRes.json();
      setEstimates(d.estimates ?? []);
    }
    if (custRes.ok) {
      const d = await custRes.json();
      setCustomers((d.items ?? []).map((c: { id: string; displayName: string }) => ({ id: c.id, label: c.displayName })));
    }
    if (accRes.ok) {
      const d = await accRes.json();
      setIncomeAccounts(
        (d.accounts ?? [])
          .filter((a: { category: string }) => a.category === "INCOME")
          .map((a: { id: string; code: string; name: string }) => ({ id: a.id, label: `${a.code} — ${a.name}` }))
      );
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
    const res = await fetch("/api/sales/estimates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        customerId,
        issueDate,
        expiryDate,
        lines: [{ description, quantity, unitPrice, incomeAccountId }],
      }),
    });
    if (res.ok) {
      pushToast({ title: "Estimate created (no GL posting)", variant: "success" });
      setShowCreate(false);
      setDescription("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to create estimate", variant: "error" });
    }
  }

  async function runAction(id: string, action: "send" | "accept" | "convert") {
    const res = await fetch(`/api/sales/estimates/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId,
        companyId,
        ...(action === "convert" ? { issueDate: new Date().toISOString().slice(0, 10) } : {}),
      }),
    });
    if (res.ok) {
      pushToast({ title: `Estimate ${action} completed`, variant: "success" });
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? `Failed to ${action} estimate`, variant: "error" });
    }
  }

  const columns: ColumnDef<EstimateRow>[] = [
    {
      key: "number",
      header: "Estimate #",
      sortable: true,
      sortValue: (r) => r.estimateNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.estimateNumber}</span>,
    },
    {
      key: "customer",
      header: "Customer",
      render: (r) => <span className="font-medium">{r.customerSnapshot?.displayName ?? "Customer"}</span>,
    },
    {
      key: "dates",
      header: "Issue / Expiry",
      render: (r) => (
        <span className="tabular-nums text-xs text-[var(--text-secondary)]">
          {r.issueDate} → {r.expiryDate}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={mapEstBadge(r.status)} />,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (r) => <MoneyDisplay amount={Number(r.total)} currency={r.currencyCode} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="flex justify-end gap-1.5">
          {r.status === "DRAFT" && (
            <Button size="sm" variant="secondary" onClick={() => runAction(r.id, "send")}>
              <Send className="mr-1 h-3 w-3" /> Send
            </Button>
          )}
          {r.status === "SENT" && (
            <Button size="sm" variant="secondary" onClick={() => runAction(r.id, "accept")}>
              <Check className="mr-1 h-3 w-3" /> Accept
            </Button>
          )}
          {r.status === "ACCEPTED" && !r.convertedInvoiceId && (
            <Button size="sm" onClick={() => runAction(r.id, "convert")}>
              <ArrowRightCircle className="mr-1 h-3 w-3" /> Convert to Invoice
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <PageContainer
      title="Estimates & Quotations"
      description="Create non-posting customer quotes and convert accepted estimates into draft invoices."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> New Estimate
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Create Customer Estimate</CardTitle>
            <CardDescription>Estimates never create General Ledger entries until converted and issued as an invoice.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <Select
                label="Customer"
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                options={[{ value: "", label: "Select customer..." }, ...customers.map((c) => ({ value: c.id, label: c.label }))]}
              />
              <TextInput label="Issue Date" type="date" required value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              <TextInput label="Expiry Date" type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
              <TextInput label="Line Description" required value={description} onChange={(e) => setDescription(e.target.value)} />
              <TextInput label="Quantity" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              <TextInput label="Unit Price" required value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              <Select
                label="Income Account"
                required
                value={incomeAccountId}
                onChange={(e) => setIncomeAccountId(e.target.value)}
                options={[{ value: "", label: "Select income account..." }, ...incomeAccounts.map((a) => ({ value: a.id, label: a.label }))]}
              />
              <div className="flex items-end gap-2 md:col-span-2">
                <Button type="submit" size="sm">Create Estimate</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={estimates}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search estimate # or customer..."
        searchFilter={(r, q) =>
          r.estimateNumber.toLowerCase().includes(q) ||
          (r.customerSnapshot?.displayName ?? "").toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
