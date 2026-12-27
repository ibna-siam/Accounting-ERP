import { NextResponse } from "next/server";
import { z } from "zod";
import { PAYMENT_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createAndPostPayment, listPayments } from "@/server/payments/service";

const createReceiptSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  cashBankAccountId: z.string().uuid(),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  currencyCode: z.string().trim().length(3).optional(),
  amount: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
  referenceNumber: z.string().trim().max(80).nullable().optional(),
  externalReference: z.string().trim().max(120).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
  allocations: z
    .array(
      z.object({
        targetId: z.string().uuid(),
        amount: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
      })
    )
    .optional(),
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

    await requirePermission("payments.view", { organizationId, companyId });
    const receipts = await listPayments({
      companyId,
      direction: "CUSTOMER_RECEIPT",
      contactId: url.searchParams.get("customerId") ?? undefined,
    });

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
    const parsed = createReceiptSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid customer receipt payload.");
    }

    const ctx = await requirePermission("payments.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const receipt = await createAndPostPayment({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      direction: "CUSTOMER_RECEIPT",
      contactId: parsed.data.customerId,
      cashBankAccountId: parsed.data.cashBankAccountId,
      paymentDate: parsed.data.paymentDate,
      paymentMethod: parsed.data.paymentMethod,
      currencyCode: parsed.data.currencyCode,
      amount: parsed.data.amount,
      referenceNumber: parsed.data.referenceNumber,
      externalReference: parsed.data.externalReference,
      notes: parsed.data.notes,
      idempotencyKey: parsed.data.idempotencyKey ?? `rcpt-${correlationId}`,
      allocations: parsed.data.allocations,
    });

    return NextResponse.json({ receipt, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
