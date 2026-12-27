import { NextResponse } from "next/server";
import { z } from "zod";
import { CONTACT_ROLES, CONTACT_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getContactDetail,
  setContactRoles,
  setContactStatus,
  updateContact,
} from "@/server/contacts/service";

const patchContactSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    contactType: z.enum(CONTACT_TYPES).optional(),
    displayName: z.string().trim().min(1).max(160).optional(),
    legalName: z.string().trim().max(180).nullable().optional(),
    firstName: z.string().trim().max(80).nullable().optional(),
    lastName: z.string().trim().max(80).nullable().optional(),
    primaryEmail: z.string().trim().email().nullable().optional().or(z.literal("")),
    secondaryEmail: z.string().trim().email().nullable().optional().or(z.literal("")),
    primaryPhone: z.string().trim().max(40).nullable().optional(),
    secondaryPhone: z.string().trim().max(40).nullable().optional(),
    website: z.string().trim().max(200).nullable().optional(),
    taxId: z.string().trim().max(64).nullable().optional(),
    businessRegNumber: z.string().trim().max(64).nullable().optional(),
    defaultCurrency: z.string().trim().length(3).optional(),
    paymentTermsDays: z.number().int().min(0).max(365).nullable().optional(),
    creditLimit: z.string().regex(/^\d+(\.\d{1,4})?$/).nullable().optional(),
    defaultSalesAccountId: z.string().uuid().nullable().optional(),
    defaultExpenseAccountId: z.string().uuid().nullable().optional(),
    taxTreatment: z.string().trim().max(64).nullable().optional(),
    notes: z.string().max(4000).nullable().optional(),
    customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  }),
  z.object({
    action: z.literal("archive"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reactivate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("set_roles"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    roles: z.array(z.enum(CONTACT_ROLES)).min(1),
  }),
]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("contacts.view", { organizationId, companyId });
    const contact = await getContactDetail({ companyId, contactId: id });
    return NextResponse.json({ contact, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchContactSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid contact update payload.");

    if (parsed.data.action === "archive" || parsed.data.action === "reactivate") {
      const ctx = await requirePermission("contacts.archive", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const contact = await setContactStatus({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        contactId: id,
        actorUserId: ctx.user.id,
        status: parsed.data.action === "archive" ? "ARCHIVED" : "ACTIVE",
      });
      return NextResponse.json({ contact, correlationId });
    }

    if (parsed.data.action === "set_roles") {
      const ctx = await requirePermission("contacts.manage_roles", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const roles = await setContactRoles({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        contactId: id,
        actorUserId: ctx.user.id,
        roles: parsed.data.roles,
      });
      return NextResponse.json({ roles, correlationId });
    }

    const ctx = await requirePermission("contacts.update", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const contact = await updateContact({
      ...parsed.data,
      primaryEmail:
        parsed.data.primaryEmail !== undefined ? parsed.data.primaryEmail || null : undefined,
      secondaryEmail:
        parsed.data.secondaryEmail !== undefined ? parsed.data.secondaryEmail || null : undefined,
      contactId: id,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ contact, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
