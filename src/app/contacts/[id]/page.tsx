"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Building2, MapPin, Tag, Users } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, FormSection, Select, TextInput } from "@/components/ui/form-controls";
import { ErrorState, LoadingSkeleton } from "@/components/ui/states";
import { useUiStore } from "@/lib/stores/ui-store";

interface ContactDetailData {
  id: string;
  contactType: string;
  displayName: string;
  legalName: string | null;
  primaryEmail: string | null;
  primaryPhone: string | null;
  website: string | null;
  taxId: string | null;
  defaultCurrency: string;
  notes: string | null;
  status: "ACTIVE" | "ARCHIVED";
  roles: Array<"CUSTOMER" | "SUPPLIER" | "OTHER">;
  addresses: Array<{
    id: string;
    addressType: string;
    label: string | null;
    addressLine1: string;
    city: string | null;
    country: string | null;
    isDefaultBilling: boolean;
    isDefaultShipping: boolean;
  }>;
  people: Array<{
    id: string;
    name: string;
    jobTitle: string | null;
    email: string | null;
    phone: string | null;
    isPrimary: boolean;
    isActive: boolean;
  }>;
  tags: Array<{ id: string; name: string }>;
  activity: Array<{ id: string; eventType: string; createdAt: string }>;
}

export default function ContactDetailPage() {
  const params = useParams<{ id: string }>();
  const contactId = params.id;
  const pushToast = useUiStore((s) => s.pushToast);

  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [contact, setContact] = React.useState<ContactDetailData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Add Address form
  const [addrType, setAddrType] = React.useState("BILLING");
  const [addrLine1, setAddrLine1] = React.useState("");
  const [addrCity, setAddrCity] = React.useState("");
  const [addrCountry, setAddrCountry] = React.useState("");
  const [isDefaultBilling, setIsDefaultBilling] = React.useState(false);

  // Add Person form
  const [personName, setPersonName] = React.useState("");
  const [personTitle, setPersonTitle] = React.useState("");
  const [personEmail, setPersonEmail] = React.useState("");

  const loadDetail = React.useCallback(
    async (orgId: string, compId: string) => {
      setLoading(true);
      setError(null);
      const res = await fetch(
        `/api/contacts/${contactId}?organizationId=${orgId}&companyId=${compId}`
      );
      setLoading(false);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error?.message ?? "Unable to load contact details.");
        return;
      }
      const d = await res.json();
      setContact(d.contact);
    },
    [contactId]
  );

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (!res.ok) {
        setLoading(false);
        setError("Sign in to view contact details.");
        return;
      }
      const d = await res.json();
      const org = d.organizations?.[0];
      const comp = d.companies?.[0];
      if (org?.id && comp?.id) {
        setOrganizationId(org.id);
        setCompanyId(comp.id);
        loadDetail(org.id, comp.id);
      } else {
        setLoading(false);
        setError("No active company found.");
      }
    });
  }, [loadDetail]);

  const onToggleArchive = async () => {
    if (!contact) return;
    const action = contact.status === "ACTIVE" ? "archive" : "reactivate";
    const res = await fetch(`/api/contacts/${contact.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, organizationId, companyId }),
    });
    if (res.ok) {
      pushToast({ title: action === "archive" ? "Contact archived" : "Contact reactivated", variant: "success" });
      loadDetail(organizationId, companyId);
    }
  };

  const onAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/contacts/${contactId}/addresses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        addressType: addrType,
        addressLine1: addrLine1,
        city: addrCity || null,
        country: addrCountry || null,
        isDefaultBilling,
      }),
    });
    if (res.ok) {
      setAddrLine1("");
      setAddrCity("");
      setAddrCountry("");
      setIsDefaultBilling(false);
      pushToast({ title: "Address added", variant: "success" });
      loadDetail(organizationId, companyId);
    }
  };

  const onAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(`/api/contacts/${contactId}/people`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        name: personName,
        jobTitle: personTitle || null,
        email: personEmail || null,
      }),
    });
    if (res.ok) {
      setPersonName("");
      setPersonTitle("");
      setPersonEmail("");
      pushToast({ title: "Associated person added", variant: "success" });
      loadDetail(organizationId, companyId);
    }
  };

  if (loading) {
    return (
      <PageContainer title="Contact Details">
        <LoadingSkeleton rows={6} />
      </PageContainer>
    );
  }

  if (error || !contact) {
    return (
      <PageContainer title="Contact Details">
        <ErrorState message={error ?? "Contact not found."} />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      title={contact.displayName}
      description={`${contact.contactType} · Currency ${contact.defaultCurrency} · Roles: ${contact.roles.join(", ")}`}
      actions={
        <>
          <StatusBadge status={contact.status === "ACTIVE" ? "paid" : "draft"} />
          <Button variant="secondary" size="sm" onClick={onToggleArchive}>
            {contact.status === "ACTIVE" ? "Archive" : "Reactivate"}
          </Button>
          <Link href="/contacts">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              All Contacts
            </Button>
          </Link>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left 2 Columns: Profile, Addresses, People */}
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[var(--brand-primary)]" />
                <CardTitle>Overview & Contact Information</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Legal Name</p>
                <p className="font-medium text-[var(--text-primary)]">{contact.legalName || "—"}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Tax ID</p>
                <p className="font-mono font-medium text-[var(--text-primary)]">{contact.taxId || "—"}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Primary Email</p>
                <p className="font-medium text-[var(--text-primary)]">{contact.primaryEmail || "—"}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Primary Phone</p>
                <p className="font-medium text-[var(--text-primary)]">{contact.primaryPhone || "—"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[var(--text-muted)]">Notes</p>
                <p className="text-[var(--text-secondary)]">{contact.notes || "No internal notes."}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[var(--brand-primary)]" />
                <CardTitle>Addresses ({contact.addresses.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {contact.addresses.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No addresses recorded.</p>
              ) : (
                <div className="space-y-2">
                  {contact.addresses.map((a) => (
                    <div key={a.id} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {a.addressType} {a.label ? `· ${a.label}` : ""}
                        </span>
                        {a.isDefaultBilling && (
                          <span className="rounded bg-[var(--brand-primary-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--brand-primary)]">
                            Default Billing
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[var(--text-secondary)]">
                        {[a.addressLine1, a.city, a.country].filter(Boolean).join(", ")}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={onAddAddress}>
                <FormSection title="Add Address">
                  <Select
                    label="Address Type"
                    value={addrType}
                    onChange={(e) => setAddrType(e.target.value)}
                    options={[
                      { value: "BILLING", label: "Billing" },
                      { value: "SHIPPING", label: "Shipping" },
                      { value: "BUSINESS", label: "Business" },
                      { value: "REGISTERED", label: "Registered" },
                    ]}
                  />
                  <TextInput label="Address Line 1" required value={addrLine1} onChange={(e) => setAddrLine1(e.target.value)} />
                  <TextInput label="City" value={addrCity} onChange={(e) => setAddrCity(e.target.value)} />
                  <TextInput label="Country" value={addrCountry} onChange={(e) => setAddrCountry(e.target.value)} />
                  <div className="md:col-span-2 flex items-center justify-between">
                    <Checkbox
                      label="Set as default billing address"
                      checked={isDefaultBilling}
                      onChange={(e) => setIsDefaultBilling(e.target.checked)}
                    />
                    <Button type="submit" size="sm">
                      Add Address
                    </Button>
                  </div>
                </FormSection>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--brand-primary)]" />
                <CardTitle>Associated People ({contact.people.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {contact.people.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No associated people added yet.</p>
              ) : (
                <div className="space-y-2">
                  {contact.people.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3 text-xs">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">{p.name}</p>
                        <p className="text-[var(--text-muted)]">{p.jobTitle || "Contact"} · {p.email || "No email"}</p>
                      </div>
                      <StatusBadge status={p.isActive ? "paid" : "draft"} />
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={onAddPerson}>
                <FormSection title="Add Associated Person">
                  <TextInput label="Full Name" required value={personName} onChange={(e) => setPersonName(e.target.value)} />
                  <TextInput label="Job Title" value={personTitle} onChange={(e) => setPersonTitle(e.target.value)} />
                  <TextInput label="Email" type="email" value={personEmail} onChange={(e) => setPersonEmail(e.target.value)} />
                  <div className="flex items-end justify-end">
                    <Button type="submit" size="sm">
                      Add Person
                    </Button>
                  </div>
                </FormSection>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Tags, Future Accounting Sections, Activity */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[var(--brand-primary)]" />
                <CardTitle>Tags</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {contact.tags.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No tags assigned.</p>
              ) : (
                contact.tags.map((t) => (
                  <span key={t.id} className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-medium">
                    {t.name}
                  </span>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Financial Activity & Balances</CardTitle>
              <CardDescription>Scheduled for Phase 7+ (Sales & Purchases)</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-[var(--text-secondary)]">
              Invoices, Bills, Payments, Statements, and A/R–A/P balances will appear here once operational billing modules are enabled. No placeholder figures are shown.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Audit & Activity History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {contact.activity.length === 0 ? (
                <p className="text-[var(--text-muted)]">No activity recorded.</p>
              ) : (
                contact.activity.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 last:border-b-0">
                    <span className="font-mono text-[11px] text-[var(--text-primary)]">{ev.eventType}</span>
                    <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                      {new Date(ev.createdAt).toLocaleDateString()}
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
