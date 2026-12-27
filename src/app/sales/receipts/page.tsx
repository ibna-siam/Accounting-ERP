"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface ReceiptRow {
  id: string;
  paymentNumber: string;
  paymentDate: string;
  paymentMethod: string;
  currencyCode: string;
  amount: string;
  allocatedAmount: string;
  unallocatedAmount: string;
  status: string;
  referenceNumber: string | null;
}

interface Option {
  id: string;
  label: string;
}

export default function CustomerReceiptsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [receipts, setReceipts] = React.useState<ReceiptRow[]>([]);
  const [customers, setCustomers] = React.useState<Option[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<Option[]>([]);
  const [openInvoices, setOpenInvoices] = React.useState<Option[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [customerId, setCustomerId] = React.useState("");
  const [cashBankAccountId, setCashBankAccountId] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = React.useState("0.00");
  const [referenceNumber, setReferenceNumber] = React.useState("");
  const [targetInvoiceId, setTargetInvoiceId] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [rcptRes, custRes, accRes, invRes] = await Promise.all([
      fetch(`/api/sales/receipts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=CUSTOMER&pageSize=100`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/sales/invoices?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (rcptRes.ok) setReceipts((await rcptRes.json()).receipts ?? []);
    if (custRes.ok) {
      setCustomers(
        ((await custRes.json()).items ?? []).map((c: { id: string; displayName: string }) => ({
          id: c.id,
          label: c.displayName,
        }))
      );
    }
    if (accRes.ok) {
      setBankAccounts(
        ((await accRes.json()).accounts ?? [])
          .filter((a: { category: string }) => a.category === "ASSET")
          .map((a: { id: string; code: string; name: string }) => ({ id: a.id, label: `${a.code} — ${a.name}` }))
      );
    }
    if (invRes.ok) {
      setOpenInvoices(
        ((await invRes.json()).invoices ?? [])
          .filter((inv: { status: string; outstandingBalance: string }) =>
            (inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID") && Number(inv.outstandingBalance) > 0
          )
          .map((inv: { id: string; invoiceNumber: string | null; outstandingBalance: string }) => ({
            id: inv.id,
            label: `${inv.invoiceNumber ?? inv.id.slice(0, 8)} (Due: ${Number(inv.outstandingBalance).toFixed(2)})`,
          }))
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
    const res = await fetch("/api/sales/receipts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        customerId,
        cashBankAccountId,
        paymentDate,
        amount,
        referenceNumber: referenceNumber.trim() || null,
        allocations: targetInvoiceId ? [{ targetId: targetInvoiceId, amount }] : undefined,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Customer receipt posted to GL (Debit Cash / Credit AR)", variant: "success" });
      setShowCreate(false);
      setAmount("0.00");
      setReferenceNumber("");
      setTargetInvoiceId("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to record customer receipt", variant: "error" });
    }
  }

  const columns: ColumnDef<ReceiptRow>[] = [
    { key: "number", header: "Receipt #", render: (r) => <span className="font-mono text-xs font-semibold">{r.paymentNumber}</span> },
    { key: "date", header: "Date", render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.paymentDate}</span> },
    { key: "method", header: "Method", render: (r) => <span className="text-xs">{r.paymentMethod.replaceAll("_", " ")}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "POSTED" ? "posted" : "voided"} /> },
    { key: "amount", header: "Received", align: "right", render: (r) => <MoneyDisplay amount={Number(r.amount)} currency={r.currencyCode} /> },
    { key: "allocated", header: "Allocated", align: "right", render: (r) => <MoneyDisplay amount={Number(r.allocatedAmount)} currency={r.currencyCode} /> },
    { key: "unallocated", header: "Unallocated", align: "right", render: (r) => <MoneyDisplay amount={Number(r.unallocatedAmount)} currency={r.currencyCode} /> },
  ];

  return (
    <PageContainer
      title="Customer Receipts & AR Allocation"
      description="Record incoming customer payments (Debit Cash-Bank / Credit AR) and allocate across open sales invoices."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Record Customer Receipt
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Record Customer Receipt</CardTitle>
            <CardDescription>Posts a single balanced GL entry via AccountingPostingService and updates invoice balances via allocation.</CardDescription>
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
              <Select
                label="Receiving Cash / Bank Account"
                required
                value={cashBankAccountId}
                onChange={(e) => setCashBankAccountId(e.target.value)}
                options={[{ value: "", label: "Select asset account..." }, ...bankAccounts.map((a) => ({ value: a.id, label: a.label }))]}
              />
              <TextInput label="Receipt Date" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
              <TextInput label="Receipt Amount" required value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TextInput label="Reference #" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="Deposit / Transfer ref" />
              <Select
                label="Allocate to Invoice (Optional)"
                value={targetInvoiceId}
                onChange={(e) => setTargetInvoiceId(e.target.value)}
                options={[{ value: "", label: "Leave unallocated for now" }, ...openInvoices.map((i) => ({ value: i.id, label: i.label }))]}
              />
              <div className="flex items-end gap-2 md:col-span-3">
                <Button type="submit" size="sm">Post Receipt</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={receipts}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search receipt # or reference..."
        searchFilter={(r, q) =>
          r.paymentNumber.toLowerCase().includes(q) || (r.referenceNumber ?? "").toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
