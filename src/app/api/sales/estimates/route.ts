import { NextResponse } from "next/server";
import { z } from "zod";
import { DISCOUNT_TYPES, TAX_TREATMENTS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createEstimate, listEstimates } from "@/server/sales/estimates-service";

const lineSchema = z.object({
  description: z.string().trim().min(1).max(300),
  quantity: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
  unit: z.string().trim().max(24).nullable().optional(),
  unitPrice: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]),
  discountType: z.enum(DISCOUNT_TYPES).optional(),
  discountValue: z.union([z.string(), z.number()]).optional(),
  taxRateId: z.string().uuid().nullable().optional(),
  taxRatePercent: z.union([z.string(), z.number()]).optional(),
  incomeAccountId: z.string().uuid(),
});

const createEstimateSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  referenceNumber: z.string().trim().max(64).nullable().optional(),
  currencyCode: z.string().trim().length(3).optional(),
  taxTreatment: z.enum(TAX_TREATMENTS).optional(),
  discountType: z.enum(DISCOUNT_TYPES).optional(),
  discountValue: z.union([z.string(), z.number()]).optional(),
  notes: z.string().max(4000).nullable().optional(),
  terms: z.string().max(4000).nullable().optional(),
  lines: z.array(lineSchema).min(1),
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

    await requirePermission("estimates.view", { organizationId, companyId });

    const estimates = await listEstimates({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
    });

    return NextResponse.json({ estimates, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createEstimateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid estimate payload.");
    }

    const ctx = await requirePermission("estimates.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const estimate = await createEstimate({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ estimate, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
