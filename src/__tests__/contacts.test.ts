import { describe, expect, it, vi } from "vitest";
import { DELETE as addressDelete, POST as addressPost } from "@/app/api/contacts/[id]/addresses/route";
import { DELETE as personDelete, POST as personPost } from "@/app/api/contacts/[id]/people/route";
import { GET as contactDetailGet, PATCH as contactPatch } from "@/app/api/contacts/[id]/route";
import { GET as exportGet } from "@/app/api/contacts/export/route";
import { GET as contactsGet, POST as contactsPost } from "@/app/api/contacts/route";
import { GET as tagsGet, POST as tagsPost } from "@/app/api/contacts/tags/route";
import {
  escapeCsvCell,
  evaluateDuplicateWarnings,
  normalizeEmail,
  normalizePhone,
  normalizeTaxOrRegId,
  slugifyTag,
} from "@/server/contacts/normalization";
import { ALL_PERMISSION_KEYS } from "@/server/rbac/permissions";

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

describe("Phase 6: Unified Contact Management (Customers & Suppliers)", () => {
  describe("Identifier Normalization & CSV Escaping", () => {
    it("normalizes emails, phones, tax IDs, and tag slugs cleanly", () => {
      expect(normalizeEmail("  Finance@Meridian.COM ")).toBe("finance@meridian.com");
      expect(normalizeEmail("   ")).toBeNull();
      expect(normalizePhone("+1 (415) 555-0199")).toBe("+14155550199");
      expect(normalizePhone("(415) 555-0199")).toBe("4155550199");
      expect(normalizeTaxOrRegId("gb-123 456 789")).toBe("GB123456789");
      expect(slugifyTag("  VIP Enterprise Clients! ")).toBe("vip-enterprise-clients");
      expect(escapeCsvCell('Acme, "Global" LLC')).toBe('"Acme, ""Global"" LLC"');
    });
  });

  describe("Duplicate Warning Detection", () => {
    const existing = [
      {
        id: "c-1",
        displayName: "Meridian Partners",
        legalName: "Meridian Partners LLC",
        normalizedEmail: "billing@meridian.com",
        normalizedPhone: "+14155550100",
        normalizedTaxId: "US99887766",
        normalizedBusinessRegNumber: "REG4455",
      },
    ];

    it("flags matching email, phone, tax ID, registration number, and name without blocking", () => {
      const warnings = evaluateDuplicateWarnings(
        {
          displayName: "Meridian Partners",
          legalName: "Meridian Partners LLC",
          normalizedEmail: "billing@meridian.com",
          normalizedPhone: "+14155550100",
          normalizedTaxId: "US99887766",
          normalizedBusinessRegNumber: "REG4455",
        },
        existing
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0].reasons.length).toBeGreaterThanOrEqual(4);
    });

    it("excludes the contact itself when editing", () => {
      const warnings = evaluateDuplicateWarnings(
        {
          displayName: "Meridian Partners",
          legalName: "Meridian Partners LLC",
          normalizedEmail: "billing@meridian.com",
          normalizedPhone: "+14155550100",
          normalizedTaxId: "US99887766",
          normalizedBusinessRegNumber: "REG4455",
        },
        existing,
        "c-1"
      );
      expect(warnings).toHaveLength(0);
    });
  });

  describe("RBAC Contact Permissions", () => {
    it("registers all 9 Phase 6 contact permissions in the catalog", () => {
      const expected = [
        "contacts.view",
        "contacts.create",
        "contacts.update",
        "contacts.archive",
        "contacts.export",
        "contacts.manage_roles",
        "contacts.manage_addresses",
        "contacts.manage_people",
        "contacts.manage_tags",
      ];
      for (const perm of expected) {
        expect(ALL_PERMISSION_KEYS).toContain(perm);
      }
    });
  });

  describe("Validation & Unauthenticated API Rejection", () => {
    const orgId = "00000000-0000-4000-8000-000000000001";
    const compId = "00000000-0000-4000-8000-000000000002";
    const contactId = "00000000-0000-4000-8000-000000000003";

    it("rejects invalid contact payloads with 400 before hitting DB", async () => {
      const badEmail = await contactsPost(
        new Request("http://127.0.0.1:3000/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            organizationId: orgId,
            companyId: compId,
            contactType: "BUSINESS",
            displayName: "Bad Email Co",
            primaryEmail: "not-an-email",
            roles: ["CUSTOMER"],
          }),
        })
      );
      expect(badEmail.status).toBe(400);

      const badType = await contactsPost(
        new Request("http://127.0.0.1:3000/api/contacts", {
          method: "POST",
          body: JSON.stringify({
            organizationId: orgId,
            companyId: compId,
            contactType: "ROBOT",
            displayName: "Invalid Type",
            roles: ["CUSTOMER"],
          }),
        })
      );
      expect(badType.status).toBe(400);
    });

    it("rejects unauthenticated requests across all contact endpoints with 401", async () => {
      expect(
        (await contactsGet(new Request(`http://127.0.0.1:3000/api/contacts?organizationId=${orgId}&companyId=${compId}`))).status
      ).toBe(401);

      expect(
        (
          await contactsPost(
            new Request("http://127.0.0.1:3000/api/contacts", {
              method: "POST",
              body: JSON.stringify({
                organizationId: orgId,
                companyId: compId,
                contactType: "BUSINESS",
                displayName: "Acme Corp",
                roles: ["CUSTOMER", "SUPPLIER"],
              }),
            })
          )
        ).status
      ).toBe(401);

      expect(
        (
          await contactDetailGet(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}?organizationId=${orgId}&companyId=${compId}`),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (
          await contactPatch(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}`, {
              method: "PATCH",
              body: JSON.stringify({ action: "archive", organizationId: orgId, companyId: compId }),
            }),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (
          await addressPost(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}/addresses`, {
              method: "POST",
              body: JSON.stringify({
                organizationId: orgId,
                companyId: compId,
                addressType: "BILLING",
                addressLine1: "100 Main St",
              }),
            }),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (
          await addressDelete(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}/addresses`, {
              method: "DELETE",
              body: JSON.stringify({ organizationId: orgId, companyId: compId, addressId: contactId }),
            }),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (
          await personPost(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}/people`, {
              method: "POST",
              body: JSON.stringify({ organizationId: orgId, companyId: compId, name: "Jane Doe" }),
            }),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (
          await personDelete(
            new Request(`http://127.0.0.1:3000/api/contacts/${contactId}/people`, {
              method: "DELETE",
              body: JSON.stringify({ organizationId: orgId, companyId: compId, personId: contactId }),
            }),
            { params: Promise.resolve({ id: contactId }) }
          )
        ).status
      ).toBe(401);

      expect(
        (await tagsGet(new Request(`http://127.0.0.1:3000/api/contacts/tags?organizationId=${orgId}&companyId=${compId}`))).status
      ).toBe(401);

      expect(
        (
          await tagsPost(
            new Request("http://127.0.0.1:3000/api/contacts/tags", {
              method: "POST",
              body: JSON.stringify({ action: "create", organizationId: orgId, companyId: compId, name: "VIP" }),
            })
          )
        ).status
      ).toBe(401);

      expect(
        (await exportGet(new Request(`http://127.0.0.1:3000/api/contacts/export?organizationId=${orgId}&companyId=${compId}`))).status
      ).toBe(401);
    });
  });
});
