"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface RequisitionRow {
  id: string;
  requisitionNumber: string;
  department: string;
  requisitionDate: string;
  requiredDate: string;
  estimatedTotal: string;
  status: string;
}

interface QuoteCompareRow {
  id: string;
  rankByPrice: number;
  supplierName: string;
  quotationReference: string;
  totalAmount: string;
  varianceFromLowest: string;
  estimatedDeliveryDays: number | null;
  status: string;
}

export default function ProcurementRequisitionsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [requisitions, setRequisitions] = React.useState<RequisitionRow[]>([]);
  const [quotes, setQuotes] = React.useState<QuoteCompareRow[]>([]);

  const [department, setDepartment] = React.useState("Operations");
  const [description, setDescription] = React.useState("");
  const [quantity, setQuantity] = React.useState("1");
  const [estimatedUnitCost, setEstimatedUnitCost] = React.useState("0");
  const [requiredDate, setRequiredDate] = React.useState(new Date().toISOString().slice(0, 10));

  const loadData = React.useCallback(async (orgId: string, compId: string) => {
    const [rRes, qRes] = await Promise.all([
      fetch(`/api/procurement/requisitions?organizationId=${orgId}&companyId=${compId}`),
      fetch(`/api/procurement/quotations?organizationId=${orgId}&companyId=${compId}`),
    ]);
    if (rRes.ok) setRequisitions((await rRes.json()).requisitions ?? []);
    if (qRes.ok) setQuotes((await qRes.json()).comparison ?? []);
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

  async function handleCreateRequisition(e: React.FormEvent) {
    e.preventDefault();
    if (!organizationId || !companyId) return;
    const today = new Date().toISOString().slice(0, 10);
    const res = await fetch("/api/procurement/requisitions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        organizationId,
        companyId,
        department,
        requisitionDate: today,
        requiredDate,
        lines: [{ description, quantity, unitCode: "PCS", estimatedUnitCost }],
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Failed to create requisition", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Requisition created", description: d.requisition.requisitionNumber, variant: "success" });
    setDescription("");
    loadData(organizationId, companyId);
  }

  async function handleTransition(requisitionId: string, action: "submit" | "approve") {
    const res = await fetch("/api/procurement/requisitions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, organizationId, companyId, requisitionId }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Transition failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: `Requisition ${action}ed`, variant: "success" });
    loadData(organizationId, companyId);
  }

  return (
    <PageContainer
      title="Purchase Requisitions & Supplier Quotations"
      description="Internal purchase requests (zero GL impact) and side-by-side supplier quotation comparison."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New Purchase Requisition</CardTitle>
            <CardDescription>Draft → Submitted → Approved → Converted to Purchase Order</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateRequisition} className="grid gap-3 sm:grid-cols-2">
              <TextInput label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} />
              <TextInput label="Required Date" type="date" value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} required />
              <TextInput label="Item / Service Description" value={description} onChange={(e) => setDescription(e.target.value)} required placeholder="Office Laptops" />
              <TextInput label="Quantity" type="number" step="0.0001" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
              <TextInput label="Est. Unit Cost" type="number" step="0.0001" value={estimatedUnitCost} onChange={(e) => setEstimatedUnitCost(e.target.value)} required />
              <div className="flex items-end">
                <Button type="submit" className="w-full">
                  <Plus className="mr-1.5 h-4 w-4" /> Save Draft
                </Button>
              </div>
            </form>

            <div className="space-y-2 pt-2">
              {requisitions.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-mono font-medium">{r.requisitionNumber}</span> · {r.department} ·{" "}
                    <MoneyDisplay amount={Number(r.estimatedTotal)} />
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={r.status === "APPROVED" || r.status === "CONVERTED" ? "posted" : "draft"} />
                    {r.status === "DRAFT" && (
                      <Button size="sm" variant="secondary" onClick={() => handleTransition(r.id, "submit")}>
                        Submit Requisition
                      </Button>
                    )}
                    {r.status === "SUBMITTED" && (
                      <Button size="sm" variant="secondary" onClick={() => handleTransition(r.id, "approve")}>
                        Approve
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Supplier Quotation Comparison</CardTitle>
            <CardDescription>Ranked by total quoted amount; missing delivery estimates shown explicitly</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {!quotes.length ? (
              <p className="text-sm text-[var(--text-secondary)]">
                No supplier quotations recorded yet. Record quotes via the procurement quotations API to compare suppliers side-by-side.
              </p>
            ) : (
              quotes.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div>
                    <span className="font-semibold">#{q.rankByPrice}</span> {q.supplierName} ({q.quotationReference})
                    <div className="text-xs text-[var(--text-secondary)]">
                      Delivery: {q.estimatedDeliveryDays !== null ? `${q.estimatedDeliveryDays} days` : "Not provided"} ·
                      Variance vs lowest: +{q.varianceFromLowest}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <MoneyDisplay amount={Number(q.totalAmount)} />
                    <StatusBadge status={q.status === "SELECTED" ? "posted" : "draft"} />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
