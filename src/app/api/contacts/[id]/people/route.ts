import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { addContactPerson, deactivateContactPerson } from "@/server/contacts/service";

const addPersonSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  jobTitle: z.string().trim().max(100).nullable().optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  phone: z.string().trim().max(40).nullable().optional(),
  isPrimary: z.boolean().default(false),
});

const deactivatePersonSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  personId: z.string().uuid(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = addPersonSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid contact person payload.");

    const ctx = await requirePermission("contacts.manage_people", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const person = await addContactPerson({
      ...parsed.data,
      email: parsed.data.email || null,
      contactId: id,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ person, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = deactivatePersonSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid person deactivation payload.");

    const ctx = await requirePermission("contacts.manage_people", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const person = await deactivateContactPerson({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      contactId: id,
      personId: parsed.data.personId,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ person, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
