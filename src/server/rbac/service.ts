import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { permissions, rolePermissions, roles, userRoleAssignments } from "@/lib/db/schema";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import type { DbTransaction } from "@/server/transactions/with-transaction";
import { withTransaction } from "@/server/transactions/with-transaction";
import { PERMISSION_CATALOG, SYSTEM_ROLE_TEMPLATES } from "./permissions";

export async function seedSystemRbac(tx?: DbTransaction) {
  const executor = tx ?? getDb();

  // Upsert permissions
  for (const perm of PERMISSION_CATALOG) {
    await executor
      .insert(permissions)
      .values(perm)
      .onConflictDoNothing({ target: permissions.key });
  }

  const allPerms = await executor.select().from(permissions);
  const permByKey = new Map(allPerms.map((p) => [p.key, p.id]));

  // Ensure system roles exist (organizationId = null)
  const existingSystemRoles = await executor
    .select()
    .from(roles)
    .where(and(eq(roles.isSystem, true), isNull(roles.organizationId)));
  const roleBySlug = new Map(existingSystemRoles.map((r) => [r.slug, r]));

  for (const tpl of SYSTEM_ROLE_TEMPLATES) {
    let role = roleBySlug.get(tpl.slug);
    if (!role) {
      const [created] = await executor
        .insert(roles)
        .values({
          organizationId: null,
          slug: tpl.slug,
          name: tpl.name,
          description: tpl.description,
          scope: tpl.scope,
          isSystem: true,
        })
        .returning();
      role = created;
      roleBySlug.set(tpl.slug, created);
    }

    for (const pKey of tpl.permissions) {
      const permId = permByKey.get(pKey);
      if (!permId) continue;
      await executor
        .insert(rolePermissions)
        .values({ roleId: role.id, permissionId: permId })
        .onConflictDoNothing();
    }
  }

  return roleBySlug;
}

export async function getEffectivePermissions(params: {
  userId: string;
  organizationId: string;
  companyId?: string | null;
}): Promise<Set<string>> {
  const db = getDb();
  const assignments = await db
    .select({ roleId: userRoleAssignments.roleId, companyId: userRoleAssignments.companyId })
    .from(userRoleAssignments)
    .where(
      and(
        eq(userRoleAssignments.userId, params.userId),
        eq(userRoleAssignments.organizationId, params.organizationId)
      )
    );

  const relevantRoleIds = assignments
    .filter((a) => a.companyId === null || (params.companyId && a.companyId === params.companyId))
    .map((a) => a.roleId);

  if (relevantRoleIds.length === 0) return new Set();

  const rows = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(inArray(rolePermissions.roleId, relevantRoleIds));

  return new Set(rows.map((r) => r.key));
}

export function assertNoPrivilegeEscalation(
  actorPermissions: Set<string>,
  targetPermissionKeys: string[]
) {
  for (const key of targetPermissionKeys) {
    if (!actorPermissions.has(key)) {
      throw new AuthorizationError(`Privilege escalation denied: missing permission '${key}'.`);
    }
  }
}

export async function createCustomRole(params: {
  organizationId: string;
  actorUserId: string;
  actorPermissions: Set<string>;
  name: string;
  slug: string;
  description?: string;
  scope: "ORGANIZATION" | "COMPANY";
  permissionKeys: string[];
}) {
  assertNoPrivilegeEscalation(params.actorPermissions, params.permissionKeys);

  return withTransaction(async (tx) => {
    const existing = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.organizationId, params.organizationId), eq(roles.slug, params.slug)));

    if (existing.length > 0) {
      throw new ConflictError(`Role slug '${params.slug}' already exists in this organization.`);
    }

    const [role] = await tx
      .insert(roles)
      .values({
        organizationId: params.organizationId,
        slug: params.slug,
        name: params.name,
        description: params.description ?? null,
        scope: params.scope,
        isSystem: false,
      })
      .returning();

    if (params.permissionKeys.length > 0) {
      const permRows = await tx
        .select()
        .from(permissions)
        .where(inArray(permissions.key, params.permissionKeys));

      if (permRows.length !== params.permissionKeys.length) {
        throw new ValidationError("One or more permission keys are invalid.");
      }

      await tx
        .insert(rolePermissions)
        .values(permRows.map((p) => ({ roleId: role.id, permissionId: p.id })));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        actorUserId: params.actorUserId,
        eventType: "role.created",
        targetType: "role",
        targetId: role.id,
        metadata: { slug: role.slug, scope: role.scope, permissionCount: params.permissionKeys.length },
      },
      tx
    );

    return role;
  });
}

export async function updateCustomRolePermissions(params: {
  organizationId: string;
  roleId: string;
  actorUserId: string;
  actorPermissions: Set<string>;
  name?: string;
  description?: string;
  permissionKeys: string[];
}) {
  assertNoPrivilegeEscalation(params.actorPermissions, params.permissionKeys);

  return withTransaction(async (tx) => {
    const [role] = await tx.select().from(roles).where(eq(roles.id, params.roleId));
    if (!role) throw new NotFoundError("Role not found.");
    if (role.isSystem) {
      throw new AuthorizationError("System-defined roles cannot be modified or deleted.");
    }
    if (role.organizationId !== params.organizationId) {
      throw new AuthorizationError("Role does not belong to this organization.");
    }

    const [updated] = await tx
      .update(roles)
      .set({
        ...(params.name ? { name: params.name } : {}),
        ...(params.description !== undefined ? { description: params.description } : {}),
        updatedAt: new Date(),
      })
      .where(eq(roles.id, role.id))
      .returning();

    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id));

    if (params.permissionKeys.length > 0) {
      const permRows = await tx
        .select()
        .from(permissions)
        .where(inArray(permissions.key, params.permissionKeys));
      await tx
        .insert(rolePermissions)
        .values(permRows.map((p) => ({ roleId: role.id, permissionId: p.id })));
    }

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        actorUserId: params.actorUserId,
        eventType: "role.updated",
        targetType: "role",
        targetId: role.id,
        metadata: { permissionCount: params.permissionKeys.length },
      },
      tx
    );

    return updated;
  });
}

export async function deleteCustomRole(params: {
  organizationId: string;
  roleId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [role] = await tx.select().from(roles).where(eq(roles.id, params.roleId));
    if (!role) throw new NotFoundError("Role not found.");
    if (role.isSystem) {
      throw new AuthorizationError("System-defined roles cannot be deleted.");
    }
    if (role.organizationId !== params.organizationId) {
      throw new AuthorizationError("Role does not belong to this organization.");
    }

    await tx.delete(roles).where(eq(roles.id, role.id));
    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        actorUserId: params.actorUserId,
        eventType: "role.deleted",
        targetType: "role",
        targetId: role.id,
        metadata: { slug: role.slug },
      },
      tx
    );
  });
}

export async function assignRoleToUser(params: {
  organizationId: string;
  companyId?: string | null;
  targetUserId: string;
  roleId: string;
  actorUserId: string;
  actorPermissions: Set<string>;
}) {
  const db = getDb();
  const [role] = await db.select().from(roles).where(eq(roles.id, params.roleId));
  if (!role) throw new NotFoundError("Role not found.");
  if (!role.isSystem && role.organizationId !== params.organizationId) {
    throw new AuthorizationError("Cannot assign a role from another organization.");
  }

  const targetPerms = await db
    .select({ key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, role.id));

  assertNoPrivilegeEscalation(
    params.actorPermissions,
    targetPerms.map((p) => p.key)
  );

  return withTransaction(async (tx) => {
    const [assignment] = await tx
      .insert(userRoleAssignments)
      .values({
        userId: params.targetUserId,
        organizationId: params.organizationId,
        companyId: params.companyId ?? null,
        roleId: role.id,
        assignedByUserId: params.actorUserId,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId ?? null,
        actorUserId: params.actorUserId,
        eventType: "role.assigned",
        targetType: "user",
        targetId: params.targetUserId,
        metadata: { roleId: role.id, roleSlug: role.slug },
      },
      tx
    );

    return assignment;
  });
}
