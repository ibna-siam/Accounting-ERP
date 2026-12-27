import "server-only";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companies, companyMembers, organizationMembers, organizations } from "@/lib/db/schema";
import { AuthenticationError, AuthorizationError, NotFoundError } from "@/lib/errors";
import { getEffectivePermissions } from "@/server/rbac/service";

export async function getCurrentSession() {
  const hdrs = await headers();
  const sessionData = await getAuth().api.getSession({ headers: hdrs });
  return sessionData;
}

export async function getCurrentUser() {
  const data = await getCurrentSession();
  return data?.user ?? null;
}

export async function requireAuth() {
  const data = await getCurrentSession();
  if (!data?.user || !data?.session) {
    throw new AuthenticationError("Authentication required.");
  }
  return {
    user: data.user,
    session: data.session as typeof data.session & {
      activeOrganizationId?: string | null;
      activeCompanyId?: string | null;
    },
  };
}

export async function requireOrganizationAccess(organizationId: string) {
  const { user, session } = await requireAuth();
  const db = getDb();

  const [membership] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.userId, user.id),
        eq(organizationMembers.status, "ACTIVE")
      )
    );

  if (!membership) {
    throw new AuthorizationError("You do not have active membership in this organization.");
  }

  const [org] = await db.select().from(organizations).where(eq(organizations.id, organizationId));
  if (!org || org.status !== "ACTIVE") {
    throw new NotFoundError("Organization not found or inactive.");
  }

  const perms = await getEffectivePermissions({ userId: user.id, organizationId });

  return { user, session, organization: org, membership, permissions: perms };
}

export async function requireCompanyAccess(companyId: string) {
  const { user, session } = await requireAuth();
  const db = getDb();

  const [company] = await db.select().from(companies).where(eq(companies.id, companyId));
  if (!company || !company.isActive) {
    throw new NotFoundError("Company not found or inactive.");
  }

  const [orgMembership] = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, company.organizationId),
        eq(organizationMembers.userId, user.id),
        eq(organizationMembers.status, "ACTIVE")
      )
    );

  if (!orgMembership) {
    throw new AuthorizationError("Active organization membership is required.");
  }

  const [compMembership] = await db
    .select()
    .from(companyMembers)
    .where(
      and(
        eq(companyMembers.companyId, companyId),
        eq(companyMembers.userId, user.id),
        eq(companyMembers.status, "ACTIVE")
      )
    );

  if (!compMembership) {
    throw new AuthorizationError("You do not have active membership in this company.");
  }

  const perms = await getEffectivePermissions({
    userId: user.id,
    organizationId: company.organizationId,
    companyId,
  });

  return { user, session, company, orgMembership, compMembership, permissions: perms };
}

export async function requirePermission(
  permissionKey: string,
  scope: { organizationId: string; companyId: string }
): Promise<Awaited<ReturnType<typeof requireCompanyAccess>>>;
export async function requirePermission(
  permissionKey: string,
  scope: { organizationId: string; companyId?: string | null }
): Promise<Awaited<ReturnType<typeof requireCompanyAccess>> | Awaited<ReturnType<typeof requireOrganizationAccess>>>;
export async function requirePermission(
  permissionKey: string,
  scope: { organizationId: string; companyId?: string | null }
) {
  if (scope.companyId) {
    const ctx = await requireCompanyAccess(scope.companyId);
    if (ctx.company.organizationId !== scope.organizationId) {
      throw new AuthorizationError("Company does not belong to the specified organization.");
    }
    if (!ctx.permissions.has(permissionKey)) {
      throw new AuthorizationError(`Missing required permission: ${permissionKey}`);
    }
    return ctx;
  }

  const ctx = await requireOrganizationAccess(scope.organizationId);
  if (!ctx.permissions.has(permissionKey)) {
    throw new AuthorizationError(`Missing required permission: ${permissionKey}`);
  }
  return ctx;
}

export async function getCurrentOrganization() {
  const { session } = await requireAuth();
  if (!session.activeOrganizationId) return null;
  return requireOrganizationAccess(session.activeOrganizationId);
}

export async function getCurrentCompany() {
  const { session } = await requireAuth();
  if (!session.activeCompanyId) return null;
  return requireCompanyAccess(session.activeCompanyId);
}
