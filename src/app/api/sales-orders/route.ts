import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  convertEstimateToSalesOrder,
  createSalesOrder,
  listSalesOrders,
} from "@/server/sales-orders/orders-service";

const createDirectSchema = z.object({
  action: z.literal("create").optional(),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  warehouseId: z.string().uuid().optional().nullable(),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requestedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  expectedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  currencyCode: z.string().trim().length(3).optional(),
  shippingCharge: z.union([z.string(), z.number()]).optional(),
  internalNotes: z.string().trim().max(1000).optional().nullable(),
  customerNotes: z.string().trim().max(1000).optional().nullable(),
  lines: z
    .array(
      z.object({
        inventoryItemId: z.string().uuid().optional().nullable(),
        incomeAccountId: z.string().uuid().optional().nullable(),
        description: z.string().trim().min(1).max(250),
        quantityOrdered: z.union([z.string(), z.number()]),
        unitCode: z.string().trim().max(20).optional(),
        unitPrice: z.union([z.string(), z.number()]),
        discountAmount: z.union([z.string(), z.number()]).optional(),
        taxRatePercent: z.union([z.string(), z.number()]).optional(),
      })
    )
    .min(1),
});

const convertEstimateSchema = z.object({
  action: z.literal("convert_estimate"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  estimateId: z.string().uuid(),
  warehouseId: z.string().uuid().optional().nullable(),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const postSchema = z.union([convertEstimateSchema, createDirectSchema]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("sales_orders.view", { organizationId, companyId });
    const orders = await listSalesOrders({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
    });
    return NextResponse.json({ orders, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid sales order payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("sales_orders.create", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    if (d.action === "convert_estimate") {
      const order = await convertEstimateToSalesOrder({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        estimateId: d.estimateId,
        warehouseId: d.warehouseId ?? null,
        orderDate: d.orderDate,
      });
      return NextResponse.json({ order, correlationId }, { status: 201 });
    }

    const order = await createSalesOrder({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ order, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
