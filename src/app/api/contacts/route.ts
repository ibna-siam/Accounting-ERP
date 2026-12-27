import { NextResponse } from "next/server";
import { z } from "zod";
import { CONTACT_ROLES, CONTACT_STATUSES, CONTACT_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createContact, listContacts } from "@/server/contacts/service";

const createContactSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  contactType: z.enum(CONTACT_TYPES),
  displayName: z.string().trim().min(1).max(160),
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
  defaultCurrency: z.string().trim().length(3).default("USD"),
  paymentTermsDays: z.number().int().min(0).max(365).nullable().optional(),
  creditLimit: z.string().regex(/^\d+(\.\d{1,4})?$/).nullable().optional(),
  defaultSalesAccountId: z.string().uuid().nullable().optional(),
  defaultExpenseAccountId: z.string().uuid().nullable().optional(),
  taxTreatment: z.string().trim().max(64).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  roles: z.array(z.enum(CONTACT_ROLES)).min(1),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("contacts.view", { organizationId, companyId });

    const roleParam = url.searchParams.get("role") ?? undefined;
    const statusParam = url.searchParams.get("status") ?? "ACTIVE";
    const typeParam = url.searchParams.get("contactType") ?? undefined;
    const sortByParam = url.searchParams.get("sortBy") === "createdAt" ? "createdAt" : "displayName";
    const sortDirParam = url.searchParams.get("sortDir") === "desc" ? "desc" : "asc";

    const result = await listContacts({
      companyId,
      search: url.searchParams.get("search") ?? undefined,
      role: roleParam as "CUSTOMER" | "SUPPLIER" | "BOTH" | "OTHER" | undefined,
      status:
        statusParam === "ALL" || CONTACT_STATUSES.includes(statusParam as "ACTIVE" | "ARCHIVED")
          ? (statusParam as "ACTIVE" | "ARCHIVED" | "ALL")
          : "ACTIVE",
      contactType: CONTACT_TYPES.includes(typeParam as "INDIVIDUAL" | "BUSINESS")
        ? (typeParam as "INDIVIDUAL" | "BUSINESS")
        : undefined,
      tagId: url.searchParams.get("tagId") ?? undefined,
      sortBy: sortByParam,
      sortDir: sortDirParam,
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    });

    return NextResponse.json({ ...result, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createContactSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid contact payload.");
    }

    const ctx = await requirePermission("contacts.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const result = await createContact({
      ...parsed.data,
      primaryEmail: parsed.data.primaryEmail || null,
      secondaryEmail: parsed.data.secondaryEmail || null,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
