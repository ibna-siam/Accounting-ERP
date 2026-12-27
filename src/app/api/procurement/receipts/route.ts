import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  postGoodsReceipt,
  reverseGoodsReceipt,
} from "@/server/procurement/orders-receipts-service";
import { getGoodsReceiptsReport } from "@/server/procurement/reporting-service";

const grnActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("post"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    poId: z.string().uuid(),
    warehouseId: z.string().uuid(),
    receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    deliveryNoteReference: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
    lines: z
      .array(
        z.object({
          poLineId: z.string().uuid(),
          quantityAccepted: z.union([z.string(), z.number()]),
          quantityRejected: z.union([z.string(), z.number()]).optional(),
          notes: z.string().trim().max(300).optional().nullable(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    grnId: z.string().uuid(),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(5).max(500),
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

    await requirePermission("procurement.receipts.view", { organizationId, companyId });
    const receipts = await getGoodsReceiptsReport(companyId);
    return NextResponse.json({ receipts, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = grnActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid goods receipt payload.");
    }

    const d = parsed.data;
    if (d.action === "reverse") {
      const ctx = await requirePermission("procurement.receipts.reverse", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const receipt = await reverseGoodsReceipt({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        grnId: d.grnId,
        reversalDate: d.reversalDate,
        reason: d.reason,
      });
      return NextResponse.json({ receipt, correlationId });
    }

    const ctx = await requirePermission("procurement.receipts.post", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const receipt = await postGoodsReceipt({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ receipt, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
