import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requireAuth, requirePermission } from "@/server/auth/guards";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/server/invitations/service";

const inviteSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid().nullable().optional(),
  email: z.string().email(),
  orgRole: z.enum(["ADMIN", "MEMBER"]).default("MEMBER"),
  roleId: z.string().uuid().nullable().optional(),
});

const acceptSchema = z.object({
  action: z.literal("accept"),
  token: z.string().min(10),
});

const revokeSchema = z.object({
  action: z.literal("revoke"),
  organizationId: z.string().uuid(),
  invitationId: z.string().uuid(),
});

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    if (body?.action === "accept") {
      const parsed = acceptSchema.safeParse(body);
      if (!parsed.success) throw new ValidationError("Invalid invitation acceptance payload.");
      const { user } = await requireAuth();
      const updated = await acceptInvitation({
        rawToken: parsed.data.token,
        userId: user.id,
        userEmail: user.email,
      });
      return NextResponse.json({ invitation: updated, correlationId });
    }

    if (body?.action === "revoke") {
      const parsed = revokeSchema.safeParse(body);
      if (!parsed.success) throw new ValidationError("Invalid invitation revocation payload.");
      const ctx = await requirePermission("users.invite", {
        organizationId: parsed.data.organizationId,
      });
      const updated = await revokeInvitation({
        organizationId: parsed.data.organizationId,
        invitationId: parsed.data.invitationId,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ invitation: updated, correlationId });
    }

    const parsed = inviteSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid invitation payload.");
    const ctx = await requirePermission("users.invite", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId ?? null,
    });
    const result = await createInvitation({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId ?? null,
      email: parsed.data.email,
      orgRole: parsed.data.orgRole,
      roleId: parsed.data.roleId ?? null,
      invitedByUserId: ctx.user.id,
    });
    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
