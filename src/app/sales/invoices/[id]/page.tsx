"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Download, Send, XCircle } from "lucide-react";
import { MoneyDisplay } from "@/components/financial/money-display";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge, TransactionStatusType } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface InvoiceDetail {
  id: string;
  invoiceNumber: string | null;
  referenceNumber: string | null;
  issueDate: string;
  dueDate: string;
  currencyCode: string;
  taxTreatment: string;
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  total: string;
  amountPaid: string;
  creditApplied: string;
  outstandingBalance: string;
  status: string;
  journalEntryId: string | null;
  reversalJournalEntryId: string | null;
  deliveryStatus: string | null;
  notes: string | null;
  customerSnapshot: { displayName?: string; legalName?: string; email?: string; taxId?: string } | null;
  billingAddressSnapshot: { addressLine1?: string; city?: string; country?: string } | null;
  lines: Array<{
    id: string;
    lineSequence: number;
    description: string;
    quantity: string;
    unitPrice: string;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
  activity: Array<{
    id: string;
    eventType: string;
    createdAt: string;
  }>;
}

function mapBadge(status: string): TransactionStatusType {
  if (status === "ISSUED") return "posted";
  if (status === "PAID") return "paid";
  if (status === "VOID") return "voided";
  return "draft";
}

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const invoiceId = params?.id ?? "";
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [invoice, setInvoice] = React.useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [voidReason, setVoidReason] = React.useState("");
  const [showVoidForm, setShowVoidForm] = React.useState(false);

  const loadInvoice = React.useCallback(async (orgId: string, compId: string) => {
    if (!orgId || !compId || !invoiceId) return;
    setLoading(true);
    const res = await fetch(
      `/api/sales/invoices/${invoiceId}?organizationId=${orgId}&companyId=${compId}`
    );
    setLoading(false);
    if (res.ok) {
      const d = await res.json();
      setInvoice(d.invoice);
    }
  }, [invoiceId]);

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) return;
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadInvoice(org.id, comp.id);
      }
    });
  }, [loadInvoice]);

  async function handleIssue() {
    const res = await fetch(`/api/sales/invoices/${invoiceId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "issue",
        organizationId,
        companyId,
        idempotencyKey: `ui-issue-${invoiceId}`,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Invoice issued and posted to General Ledger", variant: "success" });
      loadInvoice(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to issue invoice", variant: "error" });
    }
  }

  async function handleVoid(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/sales/invoices/${invoiceId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "void",
        organizationId,
        companyId,
        reason: voidReason,
        reversalDate: new Date().toISOString().slice(0, 10),
        idempotencyKey: `ui-void-${invoiceId}`,
      }),
    });
    if (res.ok) {
      pushToast({ title: "Invoice voided with reversal journal entry", variant: "success" });
      setShowVoidForm(false);
      loadInvoice(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to void invoice", variant: "error" });
    }
  }

  async function handleMarkSent() {
    const res = await fetch(`/api/sales/invoices/${invoiceId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send", organizationId, companyId, mode: "MANUAL" }),
    });
    if (res.ok) {
      pushToast({ title: "Invoice marked as sent", variant: "success" });
      loadInvoice(organizationId, companyId);
    } else {
      const err = await res.json().catch(() => ({}));
      pushToast({ title: err.error?.message ?? "Failed to mark sent", variant: "error" });
    }
  }

  function handleDownloadPdf() {
    if (!organizationId || !companyId) return;
    window.open(
      `/api/sales/invoices/${invoiceId}/pdf?organizationId=${organizationId}&companyId=${companyId}&download=1`,
      "_blank"
    );
  }

  if (loading || !invoice) {
    return (
      <PageContainer title="Invoice Detail" description="Loading invoice record...">
        <Card>
          <CardContent className="py-10 text-center text-sm text-[var(--text-secondary)]">
            {loading ? "Loading invoice..." : "Invoice not found or access denied."}
          </CardContent>
        </Card>
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={invoice.invoiceNumber ?? `Draft Invoice (${invoice.id.slice(0, 8)})`}
      description={`Customer: ${invoice.customerSnapshot?.displayName ?? "Customer"} • Issued ${invoice.issueDate} • Due ${invoice.dueDate}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/sales/invoices">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> Back
            </Button>
          </Link>
          <StatusBadge status={mapBadge(invoice.status)} />
          {invoice.status === "DRAFT" && (
            <Button size="sm" onClick={handleIssue}>
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Issue & Post to GL
            </Button>
          )}
          {invoice.status === "ISSUED" && (
            <>
              <Button variant="secondary" size="sm" onClick={handleMarkSent}>
                <Send className="mr-1.5 h-3.5 w-3.5" /> Mark Sent
              </Button>
              <Button variant="danger" size="sm" onClick={() => setShowVoidForm((v) => !v)}>
                <XCircle className="mr-1.5 h-3.5 w-3.5" /> Void / Reverse
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={handleDownloadPdf}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> PDF
          </Button>
        </div>
      }
    >
      {showVoidForm && (
        <Card className="mb-5 border-[var(--danger)]/30">
          <CardHeader>
            <CardTitle>Void & Reverse Posted Invoice</CardTitle>
            <CardDescription>
              This creates a balanced reversal journal entry through AccountingPostingService and preserves the original GL record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleVoid} className="flex flex-wrap items-end gap-3">
              <div className="min-w-[280px] flex-1">
                <TextInput
                  label="Reversal Reason"
                  required
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="e.g., Duplicate billing or cancelled order"
                />
              </div>
              <Button type="submit" variant="danger" size="sm">
                Confirm Void & Reverse
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowVoidForm(false)}>
                Cancel
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Invoice Lines</CardTitle>
            <CardDescription>Tax treatment: {invoice.taxTreatment}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-left text-xs uppercase text-[var(--text-secondary)]">
                    <th className="py-2">Description</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Unit Price</th>
                    <th className="py-2 text-right">Tax</th>
                    <th className="py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((l) => (
                    <tr key={l.id} className="border-b border-[var(--border-subtle)]/60">
                      <td className="py-2.5 font-medium text-[var(--text-primary)]">{l.description}</td>
                      <td className="py-2.5 text-right tabular-nums">{Number(l.quantity).toFixed(2)}</td>
                      <td className="py-2.5 text-right">
                        <MoneyDisplay amount={Number(l.unitPrice)} currency={invoice.currencyCode} />
                      </td>
                      <td className="py-2.5 text-right">
                        <MoneyDisplay amount={Number(l.lineTax)} currency={invoice.currencyCode} />
                      </td>
                      <td className="py-2.5 text-right font-semibold">
                        <MoneyDisplay amount={Number(l.lineTotal)} currency={invoice.currencyCode} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex justify-end">
              <dl className="w-64 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Subtotal</dt>
                  <dd><MoneyDisplay amount={Number(invoice.subtotal)} currency={invoice.currencyCode} /></dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Discount</dt>
                  <dd><MoneyDisplay amount={Number(invoice.discountTotal)} currency={invoice.currencyCode} /></dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--text-secondary)]">Tax</dt>
                  <dd><MoneyDisplay amount={Number(invoice.taxTotal)} currency={invoice.currencyCode} /></dd>
                </div>
                <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-semibold">
                  <dt>Total</dt>
                  <dd><MoneyDisplay amount={Number(invoice.total)} currency={invoice.currencyCode} /></dd>
                </div>
                <div className="flex justify-between text-xs text-[var(--text-secondary)]">
                  <dt>Credit Notes Applied</dt>
                  <dd><MoneyDisplay amount={Number(invoice.creditApplied)} currency={invoice.currencyCode} /></dd>
                </div>
                <div className="flex justify-between font-semibold text-[var(--accent-primary)]">
                  <dt>Outstanding Balance</dt>
                  <dd><MoneyDisplay amount={Number(invoice.outstandingBalance)} currency={invoice.currencyCode} /></dd>
                </div>
              </dl>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Accounting & Audit</CardTitle>
              <CardDescription>Immutable General Ledger linkage</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div>
                <span className="text-[var(--text-secondary)]">Posted Journal Entry: </span>
                <span className="font-mono font-medium">
                  {invoice.journalEntryId ? invoice.journalEntryId.slice(0, 12) + "…" : "Not posted (Draft)"}
                </span>
              </div>
              {invoice.reversalJournalEntryId && (
                <div>
                  <span className="text-[var(--text-secondary)]">Reversal Journal: </span>
                  <span className="font-mono font-medium">{invoice.reversalJournalEntryId.slice(0, 12)}…</span>
                </div>
              )}
              <div>
                <span className="text-[var(--text-secondary)]">Delivery Status: </span>
                <span className="font-medium">{invoice.deliveryStatus ?? "Not sent"}</span>
              </div>
              {invoice.billingAddressSnapshot && (
                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  <p className="font-semibold text-[var(--text-primary)]">Billing Address Snapshot</p>
                  <p className="text-[var(--text-secondary)]">
                    {[invoice.billingAddressSnapshot.addressLine1, invoice.billingAddressSnapshot.city, invoice.billingAddressSnapshot.country]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {invoice.activity.length === 0 ? (
                <p className="text-[var(--text-secondary)]">No recorded activity yet.</p>
              ) : (
                invoice.activity.map((a) => (
                  <div key={a.id} className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 pb-1.5">
                    <span className="font-medium text-[var(--text-primary)]">{a.eventType}</span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
