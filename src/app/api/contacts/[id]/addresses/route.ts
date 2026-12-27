import { NextResponse } from "next/server";
import { z } from "zod";
import { CONTACT_ADDRESS_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createContactAddress, deleteContactAddress } from "@/server/contacts/service";

const createAddressSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  addressType: z.enum(CONTACT_ADDRESS_TYPES),
  label: z.string().trim().max(80).nullable().optional(),
  addressLine1: z.string().trim().min(1).max(200),
  addressLine2: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  stateProvince: z.string().trim().max(100).nullable().optional(),
  postalCode: z.string().trim().max(32).nullable().optional(),
  country: z.string().trim().max(80).nullable().optional(),
  isDefaultBilling: z.boolean().default(false),
  isDefaultShipping: z.boolean().default(false),
});

const deleteAddressSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  addressId: z.string().uuid(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = createAddressSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid address payload.");

    const ctx = await requirePermission("contacts.manage_addresses", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const address = await createContactAddress({
      ...parsed.data,
      contactId: id,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ address, correlationId }, { status: 201 });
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
    const parsed = deleteAddressSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid address deletion payload.");

    const ctx = await requirePermission("contacts.manage_addresses", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const deleted = await deleteContactAddress({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      contactId: id,
      addressId: parsed.data.addressId,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ deleted, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
