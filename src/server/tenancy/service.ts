import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  companies,
  companyMembers,
  organizationMembers,
  organizations,
  session as sessionTable,
  userRoleAssignments,
} from "@/lib/db/schema";
import { AuthorizationError, ConflictError, NotFoundError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { seedSystemRbac } from "@/server/rbac/service";
import { withTransaction } from "@/server/transactions/with-transaction";

export async function createOrganization(params: {
  ownerUserId: string;
  sessionId?: string;
  name: string;
  slug: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
}) {
  return withTransaction(async (tx) => {
    const existing = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, params.slug));

    if (existing.length > 0) {
      throw new ConflictError(`Organization slug '${params.slug}' is already taken.`);
    }

    const [org] = await tx
      .insert(organizations)
      .values({
        name: params.name,
        slug: params.slug,
        contactEmail: params.contactEmail ?? null,
        contactPhone: params.contactPhone ?? null,
        website: params.website ?? null,
        ownerUserId: params.ownerUserId,
        status: "ACTIVE",
      })
      .returning();

    await tx.insert(organizationMembers).values({
      organizationId: org.id,
      userId: params.ownerUserId,
      orgRole: "OWNER",
      status: "ACTIVE",
    });

    const roleBySlug = await seedSystemRbac(tx);
    const ownerRole = roleBySlug.get("organization_owner");
    if (ownerRole) {
      await tx.insert(userRoleAssignments).values({
        userId: params.ownerUserId,
        organizationId: org.id,
        companyId: null,
        roleId: ownerRole.id,
        assignedByUserId: params.ownerUserId,
      });
    }

    if (params.sessionId) {
      await tx
        .update(sessionTable)
        .set({ activeOrganizationId: org.id, activeCompanyId: null, updatedAt: new Date() })
        .where(eq(sessionTable.id, params.sessionId));
    }

    await recordAuditEvent(
      {
        organizationId: org.id,
        actorUserId: params.ownerUserId,
        eventType: "organization.created",
        targetType: "organization",
        targetId: org.id,
        metadata: { name: org.name, slug: org.slug },
      },
      tx
    );

    return org;
  });
}

export async function createCompany(params: {
  organizationId: string;
  actorUserId: string;
  sessionId?: string;
  legalName: string;
  displayName: string;
  registrationNumber?: string;
  taxId?: string;
  addressLine1?: string;
  city?: string;
  country?: string;
  phone?: string;
  email?: string;
  baseCurrency?: string;
  fiscalYearStartMonth?: number;
  timezone?: string;
}) {
  return withTransaction(async (tx) => {
    const [company] = await tx
      .insert(companies)
      .values({
        organizationId: params.organizationId,
        legalName: params.legalName,
        displayName: params.displayName,
        registrationNumber: params.registrationNumber ?? null,
        taxId: params.taxId ?? null,
        addressLine1: params.addressLine1 ?? null,
        city: params.city ?? null,
        country: params.country ?? null,
        phone: params.phone ?? null,
        email: params.email ?? null,
        baseCurrency: (params.baseCurrency ?? "USD").toUpperCase(),
        fiscalYearStartMonth: params.fiscalYearStartMonth ?? 1,
        timezone: params.timezone ?? "UTC",
        isActive: true,
      })
      .returning();

    await tx.insert(companyMembers).values({
      organizationId: params.organizationId,
      companyId: company.id,
      userId: params.actorUserId,
      status: "ACTIVE",
    });

    const roleBySlug = await seedSystemRbac(tx);
    const compAdminRole = roleBySlug.get("company_admin");
    if (compAdminRole) {
      await tx.insert(userRoleAssignments).values({
        userId: params.actorUserId,
        organizationId: params.organizationId,
        companyId: company.id,
        roleId: compAdminRole.id,
        assignedByUserId: params.actorUserId,
      });
    }

    if (params.sessionId) {
      await tx
        .update(sessionTable)
        .set({
          activeOrganizationId: params.organizationId,
          activeCompanyId: company.id,
          updatedAt: new Date(),
        })
        .where(eq(sessionTable.id, params.sessionId));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: company.id,
        actorUserId: params.actorUserId,
        eventType: "company.created",
        targetType: "company",
        targetId: company.id,
        metadata: { displayName: company.displayName, baseCurrency: company.baseCurrency },
      },
      tx
    );

    return company;
  });
}

export async function switchActiveTenant(params: {
  userId: string;
  sessionId: string;
  organizationId: string;
  companyId?: string | null;
}) {
  const db = getDb();

  const [orgMem] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, params.organizationId),
        eq(organizationMembers.userId, params.userId),
        eq(organizationMembers.status, "ACTIVE")
      )
    );

  if (!orgMem) {
    throw new AuthorizationError("Cannot switch to an organization without active membership.");
  }

  let validatedCompanyId: string | null = null;
  if (params.companyId) {
    const [comp] = await db
      .select()
      .from(companies)
      .where(and(eq(companies.id, params.companyId), eq(companies.organizationId, params.organizationId)));

    if (!comp || !comp.isActive) {
      throw new NotFoundError("Company not found in target organization.");
    }

    const [compMem] = await db
      .select()
      .from(companyMembers)
      .where(
        and(
          eq(companyMembers.companyId, comp.id),
          eq(companyMembers.userId, params.userId),
          eq(companyMembers.status, "ACTIVE")
        )
      );

    if (!compMem) {
      throw new AuthorizationError("Cannot switch to a company without explicit company membership.");
    }
    validatedCompanyId = comp.id;
  }

  await db
    .update(sessionTable)
    .set({
      activeOrganizationId: params.organizationId,
      activeCompanyId: validatedCompanyId,
      updatedAt: new Date(),
    })
    .where(eq(sessionTable.id, params.sessionId));

  await recordAuditEvent({
    organizationId: params.organizationId,
    companyId: validatedCompanyId,
    actorUserId: params.userId,
    eventType: "tenant.switched",
    targetType: "session",
    targetId: params.sessionId,
  });

  return { organizationId: params.organizationId, companyId: validatedCompanyId };
}

export async function listUserTenants(userId: string) {
  const db = getDb();

  const orgs = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      orgRole: organizationMembers.orgRole,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.status, "ACTIVE"),
        eq(organizations.status, "ACTIVE")
      )
    );

  const comps = await db
    .select({
      id: companies.id,
      organizationId: companies.organizationId,
      displayName: companies.displayName,
      legalName: companies.legalName,
      baseCurrency: companies.baseCurrency,
      fiscalYearStartMonth: companies.fiscalYearStartMonth,
    })
    .from(companyMembers)
    .innerJoin(companies, eq(companyMembers.companyId, companies.id))
    .where(
      and(
        eq(companyMembers.userId, userId),
        eq(companyMembers.status, "ACTIVE"),
        eq(companies.isActive, true)
      )
    );

  return { organizations: orgs, companies: comps };
}

export async function removeCompanyMember(params: {
  organizationId: string;
  companyId: string;
  targetUserId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    await tx
      .delete(companyMembers)
      .where(
        and(
          eq(companyMembers.organizationId, params.organizationId),
          eq(companyMembers.companyId, params.companyId),
          eq(companyMembers.userId, params.targetUserId)
        )
      );

    await tx
      .delete(userRoleAssignments)
      .where(
        and(
          eq(userRoleAssignments.organizationId, params.organizationId),
          eq(userRoleAssignments.companyId, params.companyId),
          eq(userRoleAssignments.userId, params.targetUserId)
        )
      );

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId,
        actorUserId: params.actorUserId,
        eventType: "company_member.removed",
        targetType: "user",
        targetId: params.targetUserId,
      },
      tx
    );
  });
}
