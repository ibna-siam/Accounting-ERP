import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  assignTagToContact,
  createContactTag,
  listCompanyTags,
  removeTagFromContact,
} from "@/server/contacts/service";

const tagActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    name: z.string().trim().min(1).max(64),
    color: z.string().trim().max(32).nullable().optional(),
  }),
  z.object({
    action: z.literal("assign"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    contactId: z.string().uuid(),
    tagId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("remove"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    contactId: z.string().uuid(),
    tagId: z.string().uuid(),
  }),
]);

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
    const items = await listCompanyTags(companyId);
    return NextResponse.json({ items, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = tagActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid tag action payload.");

    const ctx = await requirePermission("contacts.manage_tags", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    if (parsed.data.action === "create") {
      const tag = await createContactTag({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        actorUserId: ctx.user.id,
        name: parsed.data.name,
        color: parsed.data.color,
      });
      return NextResponse.json({ tag, correlationId }, { status: 201 });
    }

    if (parsed.data.action === "assign") {
      await assignTagToContact({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        contactId: parsed.data.contactId,
        tagId: parsed.data.tagId,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ ok: true, correlationId });
    }

    await removeTagFromContact({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      contactId: parsed.data.contactId,
      tagId: parsed.data.tagId,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ ok: true, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
