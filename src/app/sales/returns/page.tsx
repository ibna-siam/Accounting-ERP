"use client";

import * as React from "react";
import Link from "next/link";
import { BadgeDollarSign, BarChart3, FileDown, Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface ReturnRow {
  customerReturn: {
    id: string;
    rmaNumber: string;
    requestDate: string;
    returnReason: string;
    status: string;
    netCreditAmount: string;
    refundableBalance: string;
    creditNoteId: string | null;
  };
  customerName: string;
}

export default function SalesReturnsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [returns, setReturns] = React.useState<ReturnRow[]>([]);
  const [customers, setCustomers] = React.useState<Array<{ id: string; displayName: string }>>([]);

  const [customerId, setCustomerId] = React.useState("");
  const [requestDate, setRequestDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [returnReason, setReturnReason] = React.useState("Defective / Damaged Item");
  const [description, setDescription] = React.useState("");
  const [originalQuantity, setOriginalQuantity] = React.useState("1");
  const [requestedQuantity, setRequestedQuantity] = React.useState("1");
  const [unitPrice, setUnitPrice] = React.useState("0");
  const [restockingFeePercent, setRestockingFeePercent] = React.useState("0");

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [rRes, cRes] = await Promise.all([
      fetch(`/api/sales-returns?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/contacts?organizationId=${orgId}&companyId=${compId}&role=CUSTOMER`),
    ]);
    if (rRes.ok) setReturns((await rRes.json()).returns ?? []);
    if (cRes.ok) {
      const list = (await cRes.json()).contacts ?? [];
      setCustomers(list);
      if (list[0] && !customerId) setCustomerId(list[0].id);
    }
  }, [customerId]);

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

  async function handleCreateRma(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId || !customerId) return;
    const res = await fetch("/api/sales-returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        customerId,
        requestDate,
        returnReason,
        restockingFeePercent,
        lines: [
          {
            description,
            originalQuantity,
            requestedQuantity,
            unitPrice,
          },
        ],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "RMA creation failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "RMA created", description: d.customerReturn.rmaNumber, variant: "success" });
    setDescription("");
    loadData(organizationId, companyId);
  }

  async function handleAction(returnId: string, action: "submit" | "approve") {
    const res = await fetch(`/api/sales-returns/${returnId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, organizationId, companyId }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: `RMA ${action} failed`, description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `RMA ${action}ed`, variant: "success" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Customer Returns & RMAs"
      description="Return Merchandise Authorizations, warehouse receipt, item inspection, disposition, credit notes, and refunds."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/sales/returns/refunds">
            <Button variant="secondary" size="sm">
              <BadgeDollarSign className="mr-1.5 h-4 w-4" /> Refund Register
            </Button>
          </Link>
          <Link href="/sales/returns/reports">
            <Button size="sm">
              <BarChart3 className="mr-1.5 h-4 w-4" /> Return Reports
            </Button>
          </Link>
        </div>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">New Return Authorization (RMA)</CardTitle>
          <CardDescription>
            Deterministic eligibility &amp; restocking fee calculation. Credit notes are only created after receipt &amp; inspection
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateRma} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Customer"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              options={customers.map((c) => ({ value: c.id, label: c.displayName }))}
            />
            <TextInput label="Request Date" type="date" value={requestDate} onChange={(e) => setRequestDate(e.target.value)} required />
            <TextInput label="Return Reason" value={returnReason} onChange={(e) => setReturnReason(e.target.value)} required />
            <TextInput label="Restocking Fee %" type="number" step="0.01" value={restockingFeePercent} onChange={(e) => setRestockingFeePercent(e.target.value)} />
            <TextInput label="Item Description" value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Returned Product" />
            <TextInput label="Original Qty" type="number" step="0.0001" value={originalQuantity} onChange={(e) => setOriginalQuantity(e.target.value)} required />
            <TextInput label="Return Qty" type="number" step="0.0001" value={requestedQuantity} onChange={(e) => setRequestedQuantity(e.target.value)} required />
            <TextInput label="Unit Price" type="number" step="0.0001" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} required />
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button type="submit">
                <Plus className="mr-1.5 h-4 w-4" /> Create RMA Draft
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">RMA Register</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!returns.length ? (
            <p className="text-sm text-[var(--text-secondary)]">No customer returns created yet.</p>
          ) : (
            returns.map(({ customerReturn: r, customerName }) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
              >
                <div>
                  <Link href={`/sales/returns/${r.id}`} className="font-mono font-medium underline">
                    {r.rmaNumber}
                  </Link>{" "}
                  — {customerName} · {r.returnReason} · {r.requestDate}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <MoneyDisplay amount={Number(r.netCreditAmount)} />
                  <StatusBadge
                    status={
                      r.status === "PROCESSED" || r.status === "CLOSED"
                        ? "posted"
                        : r.status === "SUBMITTED"
                          ? "awaiting_approval"
                          : "draft"
                    }
                  />
                  {r.status === "DRAFT" && (
                    <Button size="sm" variant="secondary" onClick={() => handleAction(r.id, "submit")}>
                      Submit RMA
                    </Button>
                  )}
                  {r.status === "SUBMITTED" && (
                    <Button size="sm" variant="secondary" onClick={() => handleAction(r.id, "approve")}>
                      Approve
                    </Button>
                  )}
                  <a
                    href={`/api/sales-returns/${r.id}/pdf?organizationId=${organizationId}&companyId=${companyId}&docType=RMA_AUTHORIZATION`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="ghost">
                      <FileDown className="h-4 w-4" />
                    </Button>
                  </a>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
