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

interface PaymentRow {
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

export default function SupplierPaymentsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [payments, setPayments] = React.useState<PaymentRow[]>([]);
  const [suppliers, setSuppliers] = React.useState<Option[]>([]);
  const [bankAccounts, setBankAccounts] = React.useState<Option[]>([]);
  const [openBills, setOpenBills] = React.useState<Option[]>([]);
  const [loading, setLoading] = React.useState(false);

  const [showCreate, setShowCreate] = React.useState(false);
  const [supplierId, setSupplierId] = React.useState("");
  const [cashBankAccountId, setCashBankAccountId] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = React.useState("0.00");
  const [referenceNumber, setReferenceNumber] = React.useState("");
  const [targetBillId, setTargetBillId] = React.useState("");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    setLoading(true);
    const [payRes, supRes, accRes, billRes] = await Promise.all([
      fetch(`/api/purchases/payments?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=SUPPLIER&pageSize=100`),
      fetch(`/api/accounting/accounts?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/purchases/bills?organizationId=${orgId}&companyId=${compId}`),
    ]);
    setLoading(false);
    if (payRes.ok) setPayments((await payRes.json()).payments ?? []);
    if (supRes.ok) {
      setSuppliers(
        ((await supRes.json()).items ?? []).map((c: { id: string; displayName: string }) => ({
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
    if (billRes.ok) {
      setOpenBills(
        ((await billRes.json()).bills ?? [])
          .filter((b: { status: string; outstandingBalance: string }) =>
            (b.status === "ISSUED" || b.status === "PARTIALLY_PAID") && Number(b.outstandingBalance) > 0
          )
          .map((b: { id: string; billNumber: string | null; outstandingBalance: string }) => ({
            id: b.id,
            label: `${b.billNumber ?? b.id.slice(0, 8)} (Due: ${Number(b.outstandingBalance).toFixed(2)})`,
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
    const res = await fetch("/api/purchases/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        supplierId,
        cashBankAccountId,
        paymentDate,
        amount,
        referenceNumber: referenceNumber.trim() || null,
        allocations: targetBillId ? [{ targetId: targetBillId, amount }] : undefined,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Supplier payment posted to GL (Debit AP / Credit Cash)", variant: "success" });
      setShowCreate(false);
      setAmount("0.00");
      setReferenceNumber("");
      setTargetBillId("");
      loadData(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to record supplier payment", variant: "error" });
    }
  }

  const columns: ColumnDef<PaymentRow>[] = [
    { key: "number", header: "Payment #", render: (r) => <span className="font-mono text-xs font-semibold">{r.paymentNumber}</span> },
    { key: "date", header: "Date", render: (r) => <span className="tabular-nums text-xs text-[var(--text-secondary)]">{r.paymentDate}</span> },
    { key: "method", header: "Method", render: (r) => <span className="text-xs">{r.paymentMethod.replaceAll("_", " ")}</span> },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status === "POSTED" ? "posted" : "voided"} /> },
    { key: "amount", header: "Total Paid", align: "right", render: (r) => <MoneyDisplay amount={Number(r.amount)} currency={r.currencyCode} /> },
    { key: "allocated", header: "Allocated", align: "right", render: (r) => <MoneyDisplay amount={Number(r.allocatedAmount)} currency={r.currencyCode} /> },
    { key: "unallocated", header: "Unallocated", align: "right", render: (r) => <MoneyDisplay amount={Number(r.unallocatedAmount)} currency={r.currencyCode} /> },
  ];

  return (
    <PageContainer
      title="Supplier Payments"
      description="Record outgoing supplier payments (Debit AP / Credit Cash-Bank) and allocate across open supplier bills."
      actions={
        <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Record Supplier Payment
        </Button>
      }
    >
      {showCreate && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Record Supplier Payment</CardTitle>
            <CardDescription>Posts a single balanced GL entry via AccountingPostingService and optionally allocates to an open bill.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
              <Select
                label="Supplier"
                required
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                options={[{ value: "", label: "Select supplier..." }, ...suppliers.map((s) => ({ value: s.id, label: s.label }))]}
              />
              <Select
                label="Paying Cash / Bank Account"
                required
                value={cashBankAccountId}
                onChange={(e) => setCashBankAccountId(e.target.value)}
                options={[{ value: "", label: "Select asset account..." }, ...bankAccounts.map((a) => ({ value: a.id, label: a.label }))]}
              />
              <TextInput label="Payment Date" type="date" required value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
              <TextInput label="Payment Amount" required value={amount} onChange={(e) => setAmount(e.target.value)} />
              <TextInput label="Reference #" value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="Wire / Check ref" />
              <Select
                label="Allocate to Bill (Optional)"
                value={targetBillId}
                onChange={(e) => setTargetBillId(e.target.value)}
                options={[{ value: "", label: "Leave unallocated for now" }, ...openBills.map((b) => ({ value: b.id, label: b.label }))]}
              />
              <div className="flex items-end gap-2 md:col-span-3">
                <Button type="submit" size="sm">Post Payment</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        data={payments}
        columns={columns}
        loading={loading}
        searchPlaceholder="Search payment # or reference..."
        searchFilter={(r, q) =>
          r.paymentNumber.toLowerCase().includes(q) || (r.referenceNumber ?? "").toLowerCase().includes(q)
        }
      />
    </PageContainer>
  );
}
