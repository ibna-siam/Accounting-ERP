import { NextResponse } from "next/server";
import { z } from "zod";
import { CUSTOMER_REFUND_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  approveOrRejectRefund,
  processCustomerRefund,
  requestCustomerRefund,
  reverseCustomerRefund,
} from "@/server/sales-returns/financials-service";
import { getSalesReturnsReport } from "@/server/sales-returns/reporting-pdf-service";

const refundActionSchema = z.union([
  z.object({
    action: z.literal("request"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    returnId: z.string().uuid(),
    cashBankAccountId: z.string().uuid().optional().nullable(),
    originalPaymentId: z.string().uuid().optional().nullable(),
    refundMethod: z.enum(CUSTOMER_REFUND_METHODS),
    refundDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.union([z.string(), z.number()]),
    externalReference: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.enum(["approve", "reject"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    refundId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("process"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    refundId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    refundId: z.string().uuid(),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(3).max(500),
    idempotencyKey: z.string().trim().min(4).max(128),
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

    await requirePermission("sales_returns.view", { organizationId, companyId });
    const report = await getSalesReturnsReport(companyId);
    return NextResponse.json({ refunds: report.refunds, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = refundActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid customer refund payload.");
    }

    const d = parsed.data;
    if (d.action === "request") {
      const ctx = await requirePermission("sales_returns.refunds.request", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const refund = await requestCustomerRefund({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ refund, correlationId }, { status: 201 });
    }

    if (d.action === "approve" || d.action === "reject") {
      const ctx = await requirePermission("sales_returns.refunds.approve", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const refund = await approveOrRejectRefund({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        refundId: d.refundId,
        decision: d.action === "approve" ? "APPROVED" : "REJECTED",
      });
      return NextResponse.json({ refund, correlationId });
    }

    if (d.action === "process") {
      const ctx = await requirePermission("sales_returns.refunds.process", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const refund = await processCustomerRefund({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        refundId: d.refundId,
        idempotencyKey: d.idempotencyKey,
      });
      return NextResponse.json({ refund, correlationId });
    }

    if (d.action !== "reverse") {
      throw new ValidationError("Unsupported refund action.");
    }
    const ctx = await requirePermission("sales_returns.refunds.reverse", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const refund = await reverseCustomerRefund({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      refundId: d.refundId,
      reversalDate: d.reversalDate,
      reason: d.reason,
      idempotencyKey: d.idempotencyKey,
    });
    return NextResponse.json({ refund, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
