import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getInvoiceDetail,
  issueInvoice,
  markInvoiceSent,
  voidOrCancelInvoice,
} from "@/server/sales/invoices-service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("issue"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("void"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("send"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    mode: z.enum(["MANUAL", "EMAIL"]).default("MANUAL"),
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

    await requirePermission("invoices.view", { organizationId, companyId });
    const invoice = await getInvoiceDetail({ companyId, invoiceId: id });

    return NextResponse.json({ invoice, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid invoice action payload.");
    }

    if (parsed.data.action === "issue") {
      const ctx = await requirePermission("invoices.issue", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const invoice = await issueInvoice({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        invoiceId: id,
        actorUserId: ctx.user.id,
        idempotencyKey: parsed.data.idempotencyKey ?? `invoice-issue-${id}`,
      });
      return NextResponse.json({ invoice, correlationId });
    }

    if (parsed.data.action === "void") {
      const ctx = await requirePermission("invoices.void", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const invoice = await voidOrCancelInvoice({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        invoiceId: id,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
        reversalDate: parsed.data.reversalDate,
        idempotencyKey: parsed.data.idempotencyKey ?? `invoice-void-${id}`,
      });
      return NextResponse.json({ invoice, correlationId });
    }

    const ctx = await requirePermission("invoices.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const invoice = await markInvoiceSent({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      invoiceId: id,
      actorUserId: ctx.user.id,
      mode: parsed.data.mode,
    });
    return NextResponse.json({ invoice, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
