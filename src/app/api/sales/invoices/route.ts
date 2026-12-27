import { NextResponse } from "next/server";
import { z } from "zod";
import { DISCOUNT_TYPES, TAX_TREATMENTS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createInvoiceDraft, listInvoices } from "@/server/sales/invoices-service";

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

const createInvoiceSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentTermsDays: z.number().int().min(0).max(365).optional(),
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

    await requirePermission("invoices.view", { organizationId, companyId });

    const invoices = await listInvoices({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
      customerId: url.searchParams.get("customerId") ?? undefined,
      search: url.searchParams.get("search") ?? undefined,
    });

    return NextResponse.json({ invoices, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid invoice payload.");
    }

    const ctx = await requirePermission("invoices.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const invoice = await createInvoiceDraft({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ invoice, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
