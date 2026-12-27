import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  releaseOrderReservations,
  reserveOrderStock,
} from "@/server/sales-orders/fulfillment-service";
import { getActiveReservationsReport } from "@/server/sales-orders/reporting-service";

const reservationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reserve"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    orderId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(4).max(128),
    allowPartial: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("release"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    orderId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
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
    const reservations = await getActiveReservationsReport(companyId);
    return NextResponse.json({ reservations, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = reservationActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid stock reservation payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("sales_orders.reservations.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    if (d.action === "reserve") {
      const result = await reserveOrderStock({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ ...result, correlationId }, { status: 201 });
    }

    const result = await releaseOrderReservations({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ ...result, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
