import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getPurchaseOrderDetail,
  revisePurchaseOrder,
  transitionPurchaseOrder,
} from "@/server/procurement/orders-receipts-service";

const poActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["submit", "approve", "reject", "issue", "cancel", "close"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    comments: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("revise"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    revisionReason: z.string().trim().min(5).max(500),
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

    await requirePermission("procurement.orders.view", { organizationId, companyId });
    const detail = await getPurchaseOrderDetail({ companyId, poId: id });
    return NextResponse.json({ ...detail, correlationId });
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
    const parsed = poActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid purchase order action payload.");
    }

    const d = parsed.data;
    if (d.action === "revise") {
      const ctx = await requirePermission("procurement.orders.revise", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const po = await revisePurchaseOrder({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        poId: id,
        revisionReason: d.revisionReason,
      });
      return NextResponse.json({ po, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "approve" || d.action === "reject"
        ? "procurement.orders.approve"
        : d.action === "issue"
          ? "procurement.orders.issue"
          : d.action === "cancel" || d.action === "close"
            ? "procurement.orders.cancel"
            : "procurement.orders.create";

    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    const po = await transitionPurchaseOrder({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      poId: id,
      action: d.action,
      comments: d.comments ?? null,
      hasElevatedApprovalPermission: ctx.permissions.has("procurement.orders.approve_elevated"),
    });
    return NextResponse.json({ po, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
