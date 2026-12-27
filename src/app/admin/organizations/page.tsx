"use client";

import * as React from "react";
import Link from "next/link";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormSection, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";

interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  orgRole: string;
}

export default function OrganizationsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [orgs, setOrgs] = React.useState<OrgSummary[]>([]);
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [contactEmail, setContactEmail] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  const loadTenants = React.useCallback(async () => {
    const res = await fetch("/api/organizations");
    if (res.ok) {
      const data = await res.json();
      setOrgs(data.organizations ?? []);
    }
  }, []);

  React.useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, slug, contactEmail }),
    });
    setLoading(false);
    const json = await res.json();
    if (!res.ok) {
      pushToast({
        title: "Unable to create organization",
        description: json.error?.message ?? "Sign in and ensure database migrations are applied.",
        variant: "error",
      });
      return;
    }
    setName("");
    setSlug("");
    setContactEmail("");
    pushToast({ title: "Organization created", description: json.organization.name, variant: "success" });
    loadTenants();
  };

  return (
    <PageContainer
      title="Organizations"
      description="Create and manage top-level practice or business organizations."
      actions={
        <Link href="/admin/companies">
          <Button variant="secondary" size="sm">
            Manage Companies
          </Button>
        </Link>
      }
    >
      <div className="space-y-5">
        <form onSubmit={onCreate}>
          <FormSection
            title="Create Organization"
            description="Requires an active authenticated session and applied Phase 4 database migrations."
          >
            <TextInput label="Organization Name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Meridian Group" />
            <TextInput label="Unique Slug" required value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="meridian-group" />
            <TextInput label="Contact Email" type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="ops@meridian.com" />
            <div className="flex items-end justify-end">
              <Button type="submit" loading={loading}>
                Create Organization
              </Button>
            </div>
          </FormSection>
        </form>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Your Organizations</CardTitle>
              <CardDescription>Server-validated organization memberships</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {orgs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">No organizations loaded. Sign in after applying migrations to view memberships.</p>
            ) : (
              orgs.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{o.name}</p>
                    <p className="text-[var(--text-muted)] font-mono">{o.slug}</p>
                  </div>
                  <span className="rounded bg-[var(--brand-primary-soft)] px-2 py-0.5 font-medium text-[var(--brand-primary)]">
                    {o.orgRole}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
