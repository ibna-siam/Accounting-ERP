import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createCustomRole } from "@/server/rbac/service";

const createRoleSchema = z.object({
  organizationId: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9_]+$/),
  description: z.string().max(240).optional(),
  scope: z.enum(["ORGANIZATION", "COMPANY"]).default("COMPANY"),
  permissionKeys: z.array(z.string()).default([]),
});

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createRoleSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid role payload.");
    const ctx = await requirePermission("roles.create", {
      organizationId: parsed.data.organizationId,
    });
    const role = await createCustomRole({
      organizationId: parsed.data.organizationId,
      actorUserId: ctx.user.id,
      actorPermissions: ctx.permissions,
      name: parsed.data.name,
      slug: parsed.data.slug,
      description: parsed.data.description,
      scope: parsed.data.scope,
      permissionKeys: parsed.data.permissionKeys,
    });
    return NextResponse.json({ role, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
