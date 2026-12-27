"use client";

import * as React from "react";
import { PageContainer } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, FormSection, Select, TextInput } from "@/components/ui/form-controls";
import { useUiStore } from "@/lib/stores/ui-store";
import { PERMISSION_CATALOG, SYSTEM_ROLE_TEMPLATES } from "@/server/rbac/permissions";

export default function UsersAndPermissionsPage() {
  const pushToast = useUiStore((s) => s.pushToast);
  const [organizationId, setOrganizationId] = React.useState("");
  const [orgs, setOrgs] = React.useState<{ id: string; name: string }[]>([]);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [roleName, setRoleName] = React.useState("");
  const [roleSlug, setRoleSlug] = React.useState("");
  const [selectedPerms, setSelectedPerms] = React.useState<Set<string>>(new Set(["company.view", "reports.view"]));

  React.useEffect(() => {
    fetch("/api/organizations").then(async (res) => {
      if (res.ok) {
        const d = await res.json();
        setOrgs(d.organizations ?? []);
        if (d.organizations?.[0]?.id) setOrganizationId(d.organizations[0].id);
      }
    });
  }, []);

  const onInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, email: inviteEmail, orgRole: "MEMBER" }),
    });
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Invitation failed", description: j.error?.message, variant: "error" });
      return;
    }
    setInviteEmail("");
    pushToast({
      title: "Invitation created",
      description: j.emailDelivered ? "Email sent." : "Email provider unconfigured; token recorded in DB.",
      variant: "success",
    });
  };

  const onCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        name: roleName,
        slug: roleSlug,
        scope: "COMPANY",
        permissionKeys: Array.from(selectedPerms),
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      pushToast({ title: "Role creation failed", description: j.error?.message, variant: "error" });
      return;
    }
    setRoleName("");
    setRoleSlug("");
    pushToast({ title: "Custom role created", description: j.role.name, variant: "success" });
  };

  return (
    <PageContainer title="Users, Invitations & RBAC" description="Manage organization invitations, system roles, and custom permission sets.">
      <div className="space-y-5">
        <form onSubmit={onInvite}>
          <FormSection title="Invite Member" description="Invitations use hashed single-use tokens and never auto-grant all companies.">
            <Select
              label="Organization"
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              options={orgs.length > 0 ? orgs.map((o) => ({ value: o.id, label: o.name })) : [{ value: "", label: "Sign in to load organizations" }]}
            />
            <TextInput label="Invitee Email" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="accountant@firm.com" />
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" disabled={!organizationId}>
                Send Invitation
              </Button>
            </div>
          </FormSection>
        </form>

        <form onSubmit={onCreateRole}>
          <FormSection title="Create Custom Role" description="Privilege escalation is blocked server-side: you can only grant permissions you hold.">
            <TextInput label="Role Name" required value={roleName} onChange={(e) => setRoleName(e.target.value)} placeholder="Senior AP Reviewer" />
            <TextInput label="Role Slug" required value={roleSlug} onChange={(e) => setRoleSlug(e.target.value)} placeholder="senior_ap_reviewer" />
            <div className="md:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
              {PERMISSION_CATALOG.map((p) => (
                <Checkbox
                  key={p.key}
                  label={p.key}
                  checked={selectedPerms.has(p.key)}
                  onChange={() =>
                    setSelectedPerms((prev) => {
                      const next = new Set(prev);
                      if (next.has(p.key)) next.delete(p.key);
                      else next.add(p.key);
                      return next;
                    })
                  }
                />
              ))}
            </div>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit" disabled={!organizationId}>
                Create Custom Role
              </Button>
            </div>
          </FormSection>
        </form>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>System Role Templates ({SYSTEM_ROLE_TEMPLATES.length})</CardTitle>
              <CardDescription>Protected built-in roles seeded into PostgreSQL</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SYSTEM_ROLE_TEMPLATES.map((r) => (
              <div key={r.slug} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">{r.name}</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
                    {r.scope}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)]">{r.description}</p>
                <p className="text-[11px] text-[var(--text-muted)]">{r.permissions.length} permissions</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
