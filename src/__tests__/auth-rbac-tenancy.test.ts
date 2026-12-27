import { describe, expect, it, vi } from "vitest";
import { POST as createCompanyPost } from "@/app/api/companies/route";
import { POST as invitationsPost } from "@/app/api/invitations/route";
import { GET as orgsGet, POST as orgsPost } from "@/app/api/organizations/route";
import { POST as rolesPost } from "@/app/api/roles/route";
import { POST as switchTenantPost } from "@/app/api/tenants/switch/route";
import { sanitizeAuditMetadata } from "@/server/audit/service";
import { hashInvitationToken } from "@/server/invitations/service";
import { ALL_PERMISSION_KEYS, PERMISSION_CATALOG, SYSTEM_ROLE_TEMPLATES } from "@/server/rbac/permissions";
import { assertNoPrivilegeEscalation } from "@/server/rbac/service";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

vi.mock("@/lib/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () => null,
    },
  }),
}));

describe("Phase 4: Auth, Multi-Tenancy, RBAC & Audit", () => {
  describe("RBAC Permission Catalog & System Roles", () => {
    it("contains extensible accounting namespaces and valid role templates", () => {
      const keySet = new Set(ALL_PERMISSION_KEYS);
      for (const ns of ["accounts.", "journal_entries.", "invoices.", "bills.", "payments.", "reports.", "banking.", "documents."]) {
        expect(ALL_PERMISSION_KEYS.some((k) => k.startsWith(ns))).toBe(true);
      }
      expect(PERMISSION_CATALOG.length).toBe(keySet.size);
      for (const role of SYSTEM_ROLE_TEMPLATES) {
        for (const p of role.permissions) {
          expect(keySet.has(p)).toBe(true);
        }
      }
    });

    it("prevents privilege escalation when actor lacks target permissions", () => {
      const actorPerms = new Set(["company.view", "reports.view"]);
      expect(() => assertNoPrivilegeEscalation(actorPerms, ["company.view"])).not.toThrow();
      expect(() => assertNoPrivilegeEscalation(actorPerms, ["company.view", "roles.create"])).toThrow(
        /Privilege escalation denied/
      );
    });
  });

  describe("Audit Log Secret Sanitization", () => {
    it("strips passwords, tokens, and secrets recursively from audit metadata", () => {
      const sanitized = sanitizeAuditMetadata({
        email: "user@example.com",
        password: "super-secret-password",
        token: "raw-session-token",
        nested: {
          secret: "secret-key",
          role: "accountant",
        },
      });
      expect(sanitized.email).toBe("user@example.com");
      expect(sanitized.password).toBeUndefined();
      expect(sanitized.token).toBeUndefined();
      expect((sanitized.nested as Record<string, unknown>).secret).toBeUndefined();
      expect((sanitized.nested as Record<string, unknown>).role).toBe("accountant");
    });
  });

  describe("Invitation Token Security", () => {
    it("hashes raw invitation tokens deterministically with SHA-256", () => {
      const raw = "abc123rawtoken";
      const h1 = hashInvitationToken(raw);
      const h2 = hashInvitationToken(raw);
      expect(h1).toBe(h2);
      expect(h1).not.toBe(raw);
      expect(h1).toHaveLength(64);
    });
  });

  describe("Unauthenticated API Rejection", () => {
    it("rejects unauthenticated requests to protected tenant and RBAC endpoints", async () => {
      const orgGetRes = await orgsGet(new Request("http://127.0.0.1:3000/api/organizations"));
      expect(orgGetRes.status).toBe(401);

      const orgPostRes = await orgsPost(
        new Request("http://127.0.0.1:3000/api/organizations", {
          method: "POST",
          body: JSON.stringify({ name: "Test Org", slug: "test-org" }),
        })
      );
      expect(orgPostRes.status).toBe(401);

      const compRes = await createCompanyPost(
        new Request("http://127.0.0.1:3000/api/companies", {
          method: "POST",
          body: JSON.stringify({
            organizationId: "00000000-0000-4000-8000-000000000001",
            legalName: "Test LLC",
            displayName: "Test",
          }),
        })
      );
      expect(compRes.status).toBe(401);

      const switchRes = await switchTenantPost(
        new Request("http://127.0.0.1:3000/api/tenants/switch", {
          method: "POST",
          body: JSON.stringify({
            organizationId: "00000000-0000-4000-8000-000000000001",
          }),
        })
      );
      expect(switchRes.status).toBe(401);

      const invRes = await invitationsPost(
        new Request("http://127.0.0.1:3000/api/invitations", {
          method: "POST",
          body: JSON.stringify({
            organizationId: "00000000-0000-4000-8000-000000000001",
            email: "invitee@example.com",
          }),
        })
      );
      expect(invRes.status).toBe(401);

      const roleRes = await rolesPost(
        new Request("http://127.0.0.1:3000/api/roles", {
          method: "POST",
          body: JSON.stringify({
            organizationId: "00000000-0000-4000-8000-000000000001",
            name: "Custom",
            slug: "custom_role",
          }),
        })
      );
      expect(roleRes.status).toBe(401);
    });
  });
});
