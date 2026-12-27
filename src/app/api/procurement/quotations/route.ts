import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  compareQuotationsForCompany,
  createRfq,
  listRfqs,
  recordSupplierQuotation,
  selectWinningQuotation,
} from "@/server/procurement/requisitions-quotations-service";

const quotationActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_rfq"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    requisitionId: z.string().uuid().optional().nullable(),
    title: z.string().trim().min(2).max(200),
    requestDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    responseDeadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    requiredDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    terms: z.string().trim().max(1000).optional().nullable(),
    invitedSupplierIds: z.array(z.string().uuid()).min(1),
    requestedItems: z
      .array(
        z.object({
          inventoryItemId: z.string().uuid().optional().nullable(),
          description: z.string().trim().min(1),
          quantity: z.string(),
          unitCode: z.string(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("record_quotation"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    rfqId: z.string().uuid().optional().nullable(),
    supplierId: z.string().uuid(),
    quotationReference: z.string().trim().min(1).max(100),
    quotationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    currencyCode: z.string().trim().length(3).optional(),
    subtotal: z.union([z.string(), z.number()]),
    discountTotal: z.union([z.string(), z.number()]).optional(),
    taxTotal: z.union([z.string(), z.number()]).optional(),
    deliveryCharge: z.union([z.string(), z.number()]).optional(),
    estimatedDeliveryDays: z.number().int().min(0).optional().nullable(),
    paymentTermsDays: z.number().int().min(0).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("select_quotation"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    quotationId: z.string().uuid(),
    justification: z.string().trim().min(5).max(500),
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

    await requirePermission("procurement.quotations.view", { organizationId, companyId });
    const rfqId = url.searchParams.get("rfqId") ?? undefined;
    const [rfqs, comparison] = await Promise.all([
      listRfqs(companyId),
      compareQuotationsForCompany({ companyId, rfqId }),
    ]);

    return NextResponse.json({ rfqs, comparison, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = quotationActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid quotation payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("procurement.quotations.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    if (d.action === "create_rfq") {
      const rfq = await createRfq({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ rfq, correlationId }, { status: 201 });
    }
    if (d.action === "record_quotation") {
      const quotation = await recordSupplierQuotation({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ quotation, correlationId }, { status: 201 });
    }

    const quotation = await selectWinningQuotation({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      quotationId: d.quotationId,
      justification: d.justification,
    });
    return NextResponse.json({ quotation, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
