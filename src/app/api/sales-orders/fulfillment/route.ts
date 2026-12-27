import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createPickList,
  createShipmentPackage,
  dispatchShipment,
  recordPickProgress,
  updateShipmentStatus,
} from "@/server/sales-orders/fulfillment-service";
import { getShipmentsReport } from "@/server/sales-orders/reporting-service";

const fulfillmentActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_pick"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    orderId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    notes: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("record_pick"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    pickListId: z.string().uuid(),
    lines: z
      .array(
        z.object({
          pickListLineId: z.string().uuid(),
          quantityPicked: z.union([z.string(), z.number()]),
          shortageQuantity: z.union([z.string(), z.number()]).optional(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("create_package"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    orderId: z.string().uuid(),
    packageNumber: z.string().trim().min(1).max(64),
    weightKg: z.union([z.string(), z.number()]).optional().nullable(),
    dimensionsText: z.string().trim().max(120).optional().nullable(),
    items: z
      .array(
        z.object({
          orderLineId: z.string().uuid(),
          quantity: z.union([z.string(), z.number()]),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("dispatch_shipment"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    orderId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    shipmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    carrierName: z.string().trim().max(120).optional().nullable(),
    deliveryMethod: z.string().trim().max(120).optional().nullable(),
    trackingNumber: z.string().trim().max(120).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
    lines: z
      .array(
        z.object({
          orderLineId: z.string().uuid(),
          quantityToShip: z.union([z.string(), z.number()]),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("update_delivery"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    shipmentId: z.string().uuid(),
    status: z.enum(["DELIVERED", "FAILED", "RETURNED"]),
    notes: z.string().trim().max(500).optional().nullable(),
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

    await requirePermission("sales_orders.view", { organizationId, companyId });
    const shipments = await getShipmentsReport(companyId);
    return NextResponse.json({ shipments, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = fulfillmentActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid fulfillment payload.");
    }

    const d = parsed.data;
    if (d.action === "create_pick") {
      const ctx = await requirePermission("sales_orders.picking.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const pickList = await createPickList({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ pickList, correlationId }, { status: 201 });
    }
    if (d.action === "record_pick") {
      const ctx = await requirePermission("sales_orders.picking.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const pickList = await recordPickProgress({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ pickList, correlationId });
    }
    if (d.action === "create_package") {
      const ctx = await requirePermission("sales_orders.packing.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const pkg = await createShipmentPackage({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ package: pkg, correlationId }, { status: 201 });
    }
    if (d.action === "dispatch_shipment") {
      const ctx = await requirePermission("sales_orders.shipments.dispatch", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const shipment = await dispatchShipment({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ shipment, correlationId }, { status: 201 });
    }

    const ctx = await requirePermission("sales_orders.shipments.deliver", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const shipment = await updateShipmentStatus({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ shipment, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
