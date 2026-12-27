import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { generateInvoiceFromSalesOrder } from "@/server/sales-orders/fulfillment-service";
import {
  amendSalesOrder,
  getSalesOrderDetail,
  transitionSalesOrder,
} from "@/server/sales-orders/orders-service";

const orderActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.enum(["submit", "approve", "reject", "confirm", "cancel", "close"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("amend"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    amendmentReason: z.string().trim().min(5).max(500),
  }),
  z.object({
    action: z.literal("generate_invoice"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    shipmentId: z.string().uuid().optional().nullable(),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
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

    await requirePermission("sales_orders.view", { organizationId, companyId });
    const detail = await getSalesOrderDetail({ companyId, orderId: id });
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
    const parsed = orderActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid sales order action payload.");
    }

    const d = parsed.data;
    if (d.action === "amend") {
      const ctx = await requirePermission("sales_orders.amend", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const order = await amendSalesOrder({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        orderId: id,
        amendmentReason: d.amendmentReason,
      });
      return NextResponse.json({ order, correlationId }, { status: 201 });
    }

    if (d.action === "generate_invoice") {
      const ctx = await requirePermission("sales_orders.invoice.generate", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const invoice = await generateInvoiceFromSalesOrder({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        orderId: id,
        shipmentId: d.shipmentId ?? null,
        issueDate: d.issueDate,
        dueDate: d.dueDate,
      });
      return NextResponse.json({ invoice, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "approve" || d.action === "reject"
        ? "sales_orders.approve"
        : d.action === "confirm"
          ? "sales_orders.confirm"
          : d.action === "cancel" || d.action === "close"
            ? "sales_orders.cancel"
            : "sales_orders.submit";

    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    const order = await transitionSalesOrder({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      orderId: id,
      action: d.action,
      reason: d.reason ?? null,
    });
    return NextResponse.json({ order, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
