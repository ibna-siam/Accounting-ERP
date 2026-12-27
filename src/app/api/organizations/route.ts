import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requireAuth } from "@/server/auth/guards";
import { createOrganization, listUserTenants } from "@/server/tenancy/service";

const createOrgSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens only."),
  contactEmail: z.string().email().optional().or(z.literal("")),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { user } = await requireAuth();
    const tenants = await listUserTenants(user.id);
    return NextResponse.json({ ...tenants, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { user, session } = await requireAuth();
    const body = await request.json().catch(() => null);
    const parsed = createOrgSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid organization payload.");
    }
    const org = await createOrganization({
      ownerUserId: user.id,
      sessionId: session.id,
      name: parsed.data.name,
      slug: parsed.data.slug,
      contactEmail: parsed.data.contactEmail || undefined,
    });
    return NextResponse.json({ organization: org, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
