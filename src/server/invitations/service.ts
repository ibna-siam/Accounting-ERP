import "server-only";
import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { companyMembers, invitations, organizationMembers, userRoleAssignments } from "@/lib/db/schema";
import { sendTransactionalEmail } from "@/lib/email";
import { getServerEnv } from "@/lib/env/server";
import { AuthorizationError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/service";
import { withTransaction } from "@/server/transactions/with-transaction";

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createInvitation(params: {
  organizationId: string;
  companyId?: string | null;
  email: string;
  orgRole?: "ADMIN" | "MEMBER";
  roleId?: string | null;
  invitedByUserId: string;
  expiresInDays?: number;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = new Date(Date.now() + (params.expiresInDays ?? 7) * 24 * 60 * 60 * 1000);

  const created = await withTransaction(async (tx) => {
    const existingPending = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, params.organizationId),
          eq(invitations.email, normalizedEmail),
          eq(invitations.status, "PENDING")
        )
      );

    if (existingPending.length > 0) {
      throw new ConflictError("A pending invitation already exists for this email in this organization.");
    }

    const [inv] = await tx
      .insert(invitations)
      .values({
        organizationId: params.organizationId,
        companyId: params.companyId ?? null,
        email: normalizedEmail,
        orgRole: params.orgRole ?? "MEMBER",
        roleId: params.roleId ?? null,
        tokenHash,
        status: "PENDING",
        invitedByUserId: params.invitedByUserId,
        expiresAt,
      })
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        companyId: params.companyId ?? null,
        actorUserId: params.invitedByUserId,
        eventType: "invitation.sent",
        targetType: "invitation",
        targetId: inv.id,
        metadata: { email: normalizedEmail, orgRole: inv.orgRole },
      },
      tx
    );

    return inv;
  });

  const baseUrl = getServerEnv().APP_URL;
  const emailRes = await sendTransactionalEmail({
    to: normalizedEmail,
    subject: "You have been invited to Meridian Accounting ERP",
    text: `Accept your invitation at: ${baseUrl}/invitations/accept?token=${rawToken}`,
    category: "invitation",
  });

  return { invitation: created, emailDelivered: emailRes.delivered };
}

export async function acceptInvitation(params: {
  rawToken: string;
  userId: string;
  userEmail: string;
}) {
  const tokenHash = hashInvitationToken(params.rawToken);
  const normalizedUserEmail = params.userEmail.trim().toLowerCase();

  return withTransaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, tokenHash));

    if (!inv) throw new NotFoundError("Invitation not found.");
    if (inv.status !== "PENDING") {
      throw new ValidationError(`Invitation cannot be accepted (status: ${inv.status}).`);
    }
    if (inv.expiresAt.getTime() < Date.now()) {
      await tx.update(invitations).set({ status: "EXPIRED" }).where(eq(invitations.id, inv.id));
      throw new ValidationError("Invitation has expired.");
    }
    if (inv.email.toLowerCase() !== normalizedUserEmail) {
      throw new AuthorizationError("Invitation email does not match the signed-in user.");
    }

    await tx
      .insert(organizationMembers)
      .values({
        organizationId: inv.organizationId,
        userId: params.userId,
        orgRole: inv.orgRole,
        status: "ACTIVE",
      })
      .onConflictDoNothing({
        target: [organizationMembers.organizationId, organizationMembers.userId],
      });

    // Company access is strictly explicit: only granted if invitation specifies companyId
    if (inv.companyId) {
      await tx
        .insert(companyMembers)
        .values({
          organizationId: inv.organizationId,
          companyId: inv.companyId,
          userId: params.userId,
          status: "ACTIVE",
        })
        .onConflictDoNothing({
          target: [companyMembers.companyId, companyMembers.userId],
        });
    }

    if (inv.roleId) {
      await tx.insert(userRoleAssignments).values({
        userId: params.userId,
        organizationId: inv.organizationId,
        companyId: inv.companyId ?? null,
        roleId: inv.roleId,
        assignedByUserId: inv.invitedByUserId,
      });
    }

    const [updated] = await tx
      .update(invitations)
      .set({
        status: "ACCEPTED",
        acceptedByUserId: params.userId,
        respondedAt: new Date(),
      })
      .where(eq(invitations.id, inv.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: inv.organizationId,
        companyId: inv.companyId ?? null,
        actorUserId: params.userId,
        eventType: "invitation.accepted",
        targetType: "invitation",
        targetId: inv.id,
      },
      tx
    );

    return updated;
  });
}

export async function revokeInvitation(params: {
  organizationId: string;
  invitationId: string;
  actorUserId: string;
}) {
  return withTransaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, params.invitationId), eq(invitations.organizationId, params.organizationId)));

    if (!inv) throw new NotFoundError("Invitation not found.");
    if (inv.status !== "PENDING") {
      throw new ValidationError("Only pending invitations can be revoked.");
    }

    const [updated] = await tx
      .update(invitations)
      .set({ status: "REVOKED", respondedAt: new Date() })
      .where(eq(invitations.id, inv.id))
      .returning();

    await recordAuditEvent(
      {
        organizationId: params.organizationId,
        actorUserId: params.actorUserId,
        eventType: "invitation.revoked",
        targetType: "invitation",
        targetId: inv.id,
      },
      tx
    );

    return updated;
  });
}
