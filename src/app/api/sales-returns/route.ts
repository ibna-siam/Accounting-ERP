import { NextResponse } from "next/server";
import { z } from "zod";
import { RETURN_SETTLEMENT_PREFERENCES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createCustomerReturn, listCustomerReturns } from "@/server/sales-returns/returns-service";

const createRmaSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  salesOrderId: z.string().uuid().optional().nullable(),
  invoiceId: z.string().uuid().optional().nullable(),
  shipmentId: z.string().uuid().optional().nullable(),
  requestDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedReturnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  returnReason: z.string().trim().min(2).max(200),
  returnDescription: z.string().trim().max(1000).optional().nullable(),
  settlementPreference: z.enum(RETURN_SETTLEMENT_PREFERENCES).optional(),
  currencyCode: z.string().trim().length(3).optional(),
  restockingFeePercent: z.union([z.string(), z.number()]).optional(),
  handlingFeeAmount: z.union([z.string(), z.number()]).optional(),
  internalNotes: z.string().trim().max(1000).optional().nullable(),
  lines: z
    .array(
      z.object({
        salesOrderLineId: z.string().uuid().optional().nullable(),
        invoiceLineId: z.string().uuid().optional().nullable(),
        shipmentLineId: z.string().uuid().optional().nullable(),
        inventoryItemId: z.string().uuid().optional().nullable(),
        incomeAccountId: z.string().uuid().optional().nullable(),
        description: z.string().trim().min(1).max(250),
        unitCode: z.string().trim().max(20).optional(),
        originalQuantity: z.union([z.string(), z.number()]),
        requestedQuantity: z.union([z.string(), z.number()]),
        unitPrice: z.union([z.string(), z.number()]),
        taxRatePercent: z.union([z.string(), z.number()]).optional(),
      })
    )
    .min(1),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("sales_returns.view", { organizationId, companyId });
    const returns = await listCustomerReturns({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
    });
    return NextResponse.json({ returns, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createRmaSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid customer return (RMA) payload.");
    }

    const ctx = await requirePermission("sales_returns.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const customerReturn = await createCustomerReturn({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ customerReturn, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
