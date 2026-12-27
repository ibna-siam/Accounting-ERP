"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { FileDown } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/lib/stores/ui-store";

interface RmaDetail {
  customerReturn: {
    id: string;
    rmaNumber: string;
    requestDate: string;
    returnReason: string;
    status: string;
    subtotalAmount: string;
    restockingFeeAmount: string;
    netCreditAmount: string;
    refundableBalance: string;
    refundedAmount: string;
    creditNoteId: string | null;
    invoiceId: string | null;
  };
  customerName: string;
  lines: Array<{
    id: string;
    description: string;
    requestedQuantity: string;
    receivedQuantity: string;
    inspectedQuantity: string;
    restockedQuantity: string;
    quarantinedQuantity: string;
    damagedQuantity: string;
    writtenOffQuantity: string;
    lineNetCredit: string;
  }>;
}

export default function CustomerReturnDetailPage() {
  const params = useParams<{ id: string }>();
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [detail, setDetail] = React.useState<RmaDetail | null>(null);

  const loadDetail = React.useCallback(async (orgId: string, compId: string, id: string) => {
    const r = await fetch(`/api/sales-returns/${id}?organizationId=${orgId}&companyId=${compId}`);
    if (r.ok) setDetail(await r.json());
  }, []);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id && params?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadDetail(org.id, comp.id, params.id);
      }
    });
  }, [params?.id, loadDetail]);

  async function handleGenerateCreditNote() {
    if (!detail) return;
    const res = await fetch(`/api/sales-returns/${detail.customerReturn.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate_credit_note",
        organizationId,
        companyId,
        issueDate: new Date().toISOString().slice(0, 10),
        idempotencyKey: `ui-rma-cn-${detail.customerReturn.id}`,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast({ title: "Credit Note failed", description: d.message ?? "Error", variant: "error" });
      return;
    }
    pushToast({ title: "Credit Note issued", variant: "success" });
    loadDetail(organizationId, companyId, detail.customerReturn.id);
  }

  const pdfUrl = (docType: string) =>
    `/api/sales-returns/${params?.id}/pdf?organizationId=${organizationId}&companyId=${companyId}&docType=${docType}`;

  return (
    <PageContainer
      title={detail ? detail.customerReturn.rmaNumber : "RMA Detail"}
      description={detail ? `${detail.customerName} · ${detail.customerReturn.returnReason}` : "Loading…"}
      actions={
        detail ? (
          <div className="flex flex-wrap gap-2">
            {!detail.customerReturn.creditNoteId && detail.customerReturn.invoiceId && (
              <Button size="sm" onClick={handleGenerateCreditNote}>
                Issue Credit Note
              </Button>
            )}
            <a href={pdfUrl("RMA_AUTHORIZATION")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm"><FileDown className="mr-1.5 h-4 w-4" /> RMA PDF</Button>
            </a>
            <a href={pdfUrl("INSPECTION_REPORT")} target="_blank" rel="noreferrer">
              <Button variant="secondary" size="sm"><FileDown className="mr-1.5 h-4 w-4" /> Inspection PDF</Button>
            </a>
          </div>
        ) : null
      }
    >
      {detail && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>Return Financial Summary</span>
                <StatusBadge status={detail.customerReturn.status === "PROCESSED" ? "posted" : "draft"} />
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs text-[var(--text-secondary)]">Gross Subtotal</div>
                <MoneyDisplay amount={Number(detail.customerReturn.subtotalAmount)} />
              </div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">Restocking Fee</div>
                <MoneyDisplay amount={Number(detail.customerReturn.restockingFeeAmount)} />
              </div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">Net Return Credit</div>
                <MoneyDisplay amount={Number(detail.customerReturn.netCreditAmount)} />
              </div>
              <div>
                <div className="text-xs text-[var(--text-secondary)]">Refundable Balance</div>
                <MoneyDisplay amount={Number(detail.customerReturn.refundableBalance)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Line Receipt &amp; Mixed-Disposition Traceability</CardTitle>
              <CardDescription>
                Physically received goods remain non-saleable until inspected and approved as RESTOCK
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {detail.lines.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] p-3 text-sm"
                >
                  <div className="font-medium">{l.description}</div>
                  <div className="flex flex-wrap gap-3 text-xs tabular-nums text-[var(--text-secondary)]">
                    <span>Req: {l.requestedQuantity}</span>
                    <span>Rec: {l.receivedQuantity}</span>
                    <span>Insp: {l.inspectedQuantity}</span>
                    <span>Restock: {l.restockedQuantity}</span>
                    <span>Quarantine: {l.quarantinedQuantity}</span>
                    <span>Damaged/WO: {Number(l.damagedQuantity) + Number(l.writtenOffQuantity)}</span>
                    <MoneyDisplay amount={Number(l.lineNetCredit)} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </PageContainer>
  );
}
