import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { convertRequisitionToPo } from "@/server/procurement/orders-receipts-service";
import {
  createRequisition,
  listRequisitions,
  transitionRequisition,
} from "@/server/procurement/requisitions-quotations-service";

const reqActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    department: z.string().trim().max(100).optional(),
    requisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    requiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    preferredSupplierId: z.string().uuid().optional().nullable(),
    currencyCode: z.string().trim().length(3).optional(),
    justification: z.string().trim().max(500).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    lines: z
      .array(
        z.object({
          inventoryItemId: z.string().uuid().optional().nullable(),
          expenseAccountId: z.string().uuid().optional().nullable(),
          description: z.string().trim().min(1).max(250),
          quantity: z.union([z.string(), z.number()]),
          unitCode: z.string().trim().max(20).optional(),
          estimatedUnitCost: z.union([z.string(), z.number()]),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.enum(["submit", "approve", "reject", "cancel"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    requisitionId: z.string().uuid(),
    reason: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("convert_to_po"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    requisitionId: z.string().uuid(),
    supplierId: z.string().uuid(),
    warehouseId: z.string().uuid().optional().nullable(),
    orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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

    await requirePermission("procurement.requisitions.view", { organizationId, companyId });
    const requisitions = await listRequisitions(companyId);
    return NextResponse.json({ requisitions, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = reqActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid purchase requisition payload.");
    }

    const d = parsed.data;
    if (d.action === "create") {
      const ctx = await requirePermission("procurement.requisitions.create", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const requisition = await createRequisition({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ requisition, correlationId }, { status: 201 });
    }

    if (d.action === "convert_to_po") {
      const ctx = await requirePermission("procurement.orders.create", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const po = await convertRequisitionToPo({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ po, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "approve" || d.action === "reject"
        ? "procurement.requisitions.approve"
        : "procurement.requisitions.create";
    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const requisition = await transitionRequisition({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      requisitionId: d.requisitionId,
      action: d.action,
      reason: d.reason ?? null,
    });
    return NextResponse.json({ requisition, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
