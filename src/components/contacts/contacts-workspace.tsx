"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Plus } from "lucide-react";
import { PageContainer } from "@/components/layout/app-shell";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ColumnDef, DataTable } from "@/components/ui/data-table";
import { Checkbox, FormSection, Select, Textarea, TextInput } from "@/components/ui/form-controls";
import { FilterToolbar, Pagination } from "@/components/ui/states";
import { useUiStore } from "@/lib/stores/ui-store";

interface ContactListItem {
  id: string;
  contactType: "INDIVIDUAL" | "BUSINESS";
  displayName: string;
  legalName: string | null;
  primaryEmail: string | null;
  primaryPhone: string | null;
  defaultCurrency: string;
  status: "ACTIVE" | "ARCHIVED";
  roles: Array<"CUSTOMER" | "SUPPLIER" | "OTHER">;
  tags: Array<{ id: string; name: string; slug: string; color: string | null }>;
}

interface DuplicateWarning {
  contactId: string;
  displayName: string;
  reasons: string[];
}

export function ContactsWorkspace({
  title,
  description,
  defaultRoleFilter = "",
  defaultCreateRoles = ["CUSTOMER"],
}: {
  title: string;
  description: string;
  defaultRoleFilter?: "" | "CUSTOMER" | "SUPPLIER" | "BOTH" | "OTHER";
  defaultCreateRoles?: Array<"CUSTOMER" | "SUPPLIER" | "OTHER">;
}) {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [companyId, setCompanyId] = React.useState("");
  const [items, setItems] = React.useState<ContactListItem[]>([]);
  const [totalCount, setTotalCount] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(false);

  // Filters
  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState(defaultRoleFilter);
  const [statusFilter, setStatusFilter] = React.useState("ACTIVE");
  const [typeFilter, setTypeFilter] = React.useState("");

  // Create form state
  const [showCreate, setShowCreate] = React.useState(false);
  const [contactType, setContactType] = React.useState<"BUSINESS" | "INDIVIDUAL">("BUSINESS");
  const [displayName, setDisplayName] = React.useState("");
  const [legalName, setLegalName] = React.useState("");
  const [primaryEmail, setPrimaryEmail] = React.useState("");
  const [primaryPhone, setPrimaryPhone] = React.useState("");
  const [taxId, setTaxId] = React.useState("");
  const [defaultCurrency, setDefaultCurrency] = React.useState("USD");
  const [notes, setNotes] = React.useState("");
  const [selectedRoles, setSelectedRoles] = React.useState<Set<"CUSTOMER" | "SUPPLIER" | "OTHER">>(
    new Set(defaultCreateRoles)
  );
  const [duplicateWarnings, setDuplicateWarnings] = React.useState<DuplicateWarning[]>([]);
  const [submitting, setSubmitting] = React.useState(false);

  const loadContacts = React.useCallback(
    async (orgId: string, compId: string, targetPage = 1) => {
      if (!orgId || !compId) return;
      setLoading(true);
      const qs = new URLSearchParams({
        organizationId: orgId,
        companyId: compId,
        page: String(targetPage),
        pageSize: "25",
        status: statusFilter,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (roleFilter) qs.set("role", roleFilter);
      if (typeFilter) qs.set("contactType", typeFilter);

      const res = await fetch(`/api/contacts?${qs.toString()}`);
      setLoading(false);
      if (res.ok) {
        const d = await res.json();
        setItems(d.items ?? []);
        setTotalCount(d.totalCount ?? 0);
        setPage(d.page ?? 1);
      }
    },
    [search, roleFilter, statusFilter, typeFilter]
  );

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (res.ok) {
        const d = await res.json();
        const org = d.organizations?.[0];
        const comp = d.companies?.[0];
        if (org?.id && comp?.id) {
          setOrganizationId(org.id);
          setCompanyId(comp.id);
          loadContacts(org.id, comp.id, 1);
        }
      }
    });
  }, [loadContacts]);

  const toggleRole = (role: "CUSTOMER" | "SUPPLIER" | "OTHER") => {
    setSelectedRoles((prev) => {
      const next = new Set(prev);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  };

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRoles.size === 0) {
      pushToast({ title: "Select at least one role", variant: "warning" });
      return;
    }
    setSubmitting(true);
    const res = await fetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        companyId,
        contactType,
        displayName,
        legalName: legalName || null,
        primaryEmail: primaryEmail || null,
        primaryPhone: primaryPhone || null,
        taxId: taxId || null,
        defaultCurrency,
        notes: notes || null,
        roles: Array.from(selectedRoles),
      }),
    });
    setSubmitting(false);
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Unable to create contact", description: j.error?.message, variant: "error" });
      return;
    }
    setDuplicateWarnings(j.duplicateWarnings ?? []);
    setDisplayName("");
    setLegalName("");
    setPrimaryEmail("");
    setPrimaryPhone("");
    setTaxId("");
    setNotes("");
    pushToast({
      title: "Contact created",
      description:
        j.duplicateWarnings?.length > 0
          ? `${j.contact.displayName} saved (${j.duplicateWarnings.length} potential duplicate warning(s)).`
          : j.contact.displayName,
      variant: j.duplicateWarnings?.length > 0 ? "warning" : "success",
    });
    loadContacts(organizationId, companyId, 1);
  };

  const exportUrl =
    organizationId && companyId
      ? `/api/contacts/export?organizationId=${organizationId}&companyId=${companyId}&status=${statusFilter}${roleFilter ? `&role=${roleFilter}` : ""}${search ? `&search=${encodeURIComponent(search)}` : ""}`
      : "";

  const columns: ColumnDef<ContactListItem>[] = [
    {
      key: "name",
      header: "Contact",
      render: (r) => (
        <div className="space-y-0.5">
          <Link
            href={`/contacts/${r.id}`}
            className="text-sm font-medium text-[var(--brand-primary)] hover:underline"
          >
            {r.displayName}
          </Link>
          <p className="text-[11px] text-[var(--text-muted)]">
            {r.contactType === "BUSINESS" ? r.legalName || "Business" : "Individual"}
          </p>
        </div>
      ),
    },
    {
      key: "roles",
      header: "Roles",
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.roles.map((role) => (
            <span
              key={role}
              className="rounded-[var(--radius-xs)] bg-[var(--brand-primary-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--brand-primary)]"
            >
              {role}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "email",
      header: "Email & Phone",
      render: (r) => (
        <div className="text-xs text-[var(--text-secondary)]">
          <p>{r.primaryEmail || "—"}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{r.primaryPhone || ""}</p>
        </div>
      ),
    },
    {
      key: "currency",
      header: "Currency",
      render: (r) => <span className="font-mono text-xs">{r.defaultCurrency}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <StatusBadge status={r.status === "ACTIVE" ? "paid" : "draft"} />,
    },
  ];

  const totalPages = Math.max(1, Math.ceil(totalCount / 25));

  return (
    <PageContainer
      title={title}
      description={description}
      actions={
        <>
          {exportUrl && (
            <a href={exportUrl}>
              <Button variant="secondary" size="sm">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </a>
          )}
          <Button size="sm" onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-3.5 w-3.5" />
            {showCreate ? "Hide Form" : "New Contact"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {duplicateWarnings.length > 0 && (
          <Card className="border-[var(--status-warning)]/40 bg-[var(--status-warning-soft)]/50">
            <CardHeader>
              <div>
                <CardTitle>Potential Duplicate Contacts Detected</CardTitle>
                <CardDescription>
                  No records were merged or overwritten. Review matching contacts below:
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              {duplicateWarnings.map((w) => (
                <div key={w.contactId} className="flex items-center justify-between gap-2">
                  <Link href={`/contacts/${w.contactId}`} className="font-medium text-[var(--brand-primary)] hover:underline">
                    {w.displayName}
                  </Link>
                  <span className="text-[var(--text-secondary)]">{w.reasons.join(" · ")}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {showCreate && (
          <form onSubmit={onCreate}>
            <FormSection
              title="Create Contact"
              description="Unified contact record: a single business or individual can hold both Customer and Supplier roles."
            >
              <Select
                label="Contact Type"
                value={contactType}
                onChange={(e) => setContactType(e.target.value as "BUSINESS" | "INDIVIDUAL")}
                options={[
                  { value: "BUSINESS", label: "Business / Legal Entity" },
                  { value: "INDIVIDUAL", label: "Individual" },
                ]}
              />
              <TextInput
                label="Display Name"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Acme Advisory Ltd"
              />
              <TextInput
                label="Legal / Registered Name"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
              />
              <TextInput
                label="Primary Email"
                type="email"
                value={primaryEmail}
                onChange={(e) => setPrimaryEmail(e.target.value)}
              />
              <TextInput
                label="Primary Phone"
                value={primaryPhone}
                onChange={(e) => setPrimaryPhone(e.target.value)}
              />
              <TextInput
                label="Tax ID / VAT Number"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
              />
              <Select
                label="Default Currency"
                value={defaultCurrency}
                onChange={(e) => setDefaultCurrency(e.target.value)}
                options={[
                  { value: "USD", label: "USD — US Dollar" },
                  { value: "GBP", label: "GBP — British Pound" },
                  { value: "EUR", label: "EUR — Euro" },
                  { value: "AUD", label: "AUD — Australian Dollar" },
                ]}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-[var(--text-primary)]">Relationship Roles</span>
                <div className="flex flex-wrap gap-4 pt-1">
                  <Checkbox
                    label="Customer"
                    checked={selectedRoles.has("CUSTOMER")}
                    onChange={() => toggleRole("CUSTOMER")}
                  />
                  <Checkbox
                    label="Supplier"
                    checked={selectedRoles.has("SUPPLIER")}
                    onChange={() => toggleRole("SUPPLIER")}
                  />
                  <Checkbox
                    label="Other"
                    checked={selectedRoles.has("OTHER")}
                    onChange={() => toggleRole("OTHER")}
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <Textarea
                  label="Internal Notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Account preferences, onboarding details..."
                />
              </div>
              <div className="md:col-span-2 flex justify-end">
                <Button type="submit" loading={submitting} disabled={!companyId}>
                  Save Contact
                </Button>
              </div>
            </FormSection>
          </form>
        )}

        <FilterToolbar>
          <div className="w-full sm:w-64">
            <TextInput
              aria-label="Search contacts"
              placeholder="Search name, email, phone, tax ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            aria-label="Role filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
            className="h-9 py-1 text-xs"
            options={[
              { value: "", label: "All Roles" },
              { value: "CUSTOMER", label: "Customers" },
              { value: "SUPPLIER", label: "Suppliers" },
              { value: "BOTH", label: "Both Customer & Supplier" },
              { value: "OTHER", label: "Other" },
            ]}
          />
          <Select
            aria-label="Type filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 py-1 text-xs"
            options={[
              { value: "", label: "All Types" },
              { value: "BUSINESS", label: "Business" },
              { value: "INDIVIDUAL", label: "Individual" },
            ]}
          />
          <Select
            aria-label="Status filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 py-1 text-xs"
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "ARCHIVED", label: "Archived" },
              { value: "ALL", label: "All Statuses" },
            ]}
          />
          <Button size="sm" onClick={() => loadContacts(organizationId, companyId, 1)} disabled={!companyId}>
            Apply
          </Button>
        </FilterToolbar>

        <DataTable
          data={items}
          columns={columns}
          loading={loading}
          emptyTitle="No contacts found"
          emptyDescription="Sign in to a company with applied Phase 6 migrations or create your first contact above."
          pageSize={25}
        />

        {totalCount > 25 && (
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalCount}
            pageSize={25}
            onPageChange={(next) => loadContacts(organizationId, companyId, next)}
          />
        )}
      </div>
    </PageContainer>
  );
}
