import { NextResponse } from "next/server";
import { z } from "zod";
import { RETURN_DISPOSITIONS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { generateCreditNoteForReturn } from "@/server/sales-returns/financials-service";
import {
  getCustomerReturnDetail,
  postReturnGoodsReceipt,
  recordReturnInspection,
  transitionCustomerReturn,
} from "@/server/sales-returns/returns-service";

const transitionSchema = z.object({
  action: z.enum(["submit", "review", "approve", "reject", "hold", "cancel", "close"]),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  reason: z.string().trim().max(500).optional().nullable(),
});

const receiveSchema = z.object({
  action: z.literal("receive"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  receiptDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deliveryReference: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(128),
  lines: z
    .array(
      z.object({
        returnLineId: z.string().uuid(),
        receivedQuantity: z.union([z.string(), z.number()]),
        damagedOnArrivalQuantity: z.union([z.string(), z.number()]).optional(),
        missingQuantity: z.union([z.string(), z.number()]).optional(),
        notes: z.string().trim().max(300).optional().nullable(),
      })
    )
    .min(1),
});

const inspectSchema = z.object({
  action: z.literal("inspect"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  returnLineId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  inspectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  condition: z.enum(["NEW_UNOPENED", "OPENED_GOOD", "DEFECTIVE", "DAMAGED"]),
  disposition: z.enum(RETURN_DISPOSITIONS),
  quantity: z.union([z.string(), z.number()]),
  unitCostOverride: z.union([z.string(), z.number()]).optional(),
  inspectionNotes: z.string().trim().max(500).optional().nullable(),
  idempotencyKey: z.string().trim().min(4).max(128),
});

const creditNoteSchema = z.object({
  action: z.literal("generate_credit_note"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  autoIssue: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(4).max(128),
});

const actionSchema = z.union([transitionSchema, receiveSchema, inspectSchema, creditNoteSchema]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("sales_returns.view", { organizationId, companyId });
    const detail = await getCustomerReturnDetail({ companyId, returnId: id });
    return NextResponse.json({ ...detail, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid customer return action payload.");
    }

    const d = parsed.data;
    if (d.action === "receive") {
      const ctx = await requirePermission("sales_returns.receive", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const receipt = await postReturnGoodsReceipt({
        ...d,
        returnId: id,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ receipt, correlationId }, { status: 201 });
    }

    if (d.action === "inspect") {
      const ctx = await requirePermission("sales_returns.inspect", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const inspection = await recordReturnInspection({
        ...d,
        returnId: id,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ inspection, correlationId }, { status: 201 });
    }

    if (d.action === "generate_credit_note") {
      const ctx = await requirePermission("sales_returns.credit_note.generate", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const creditNote = await generateCreditNoteForReturn({
        ...d,
        returnId: id,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ creditNote, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "submit" || d.action === "cancel"
        ? "sales_returns.create"
        : "sales_returns.approve";
    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const customerReturn = await transitionCustomerReturn({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      returnId: id,
      action: d.action,
      reason: d.reason ?? null,
    });
    return NextResponse.json({ customerReturn, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
