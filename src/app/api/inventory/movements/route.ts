import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  recordStockIssue,
  recordStockReceipt,
  reverseStockMovement,
} from "@/server/inventory/ledger-service";
import { getStockMovementReport } from "@/server/inventory/reporting-service";

const receiptSchema = z.object({
  action: z.enum(["receipt", "opening_balance", "adjustment_increase", "customer_return"]),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantity: z.union([z.string(), z.number()]),
  unitCost: z.union([z.string(), z.number()]),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceType: z
    .enum(["OPENING_BALANCE", "SUPPLIER_BILL", "DIRECT_RECEIPT", "CREDIT_NOTE", "ADJUSTMENT"])
    .optional(),
  sourceId: z.string().max(128).optional().nullable(),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  offsetAccountId: z.string().uuid().optional().nullable(),
  skipJournalPosting: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(4).max(128),
});

const issueSchema = z.object({
  action: z.enum(["issue", "adjustment_decrease", "write_off", "supplier_return"]),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
  warehouseId: z.string().uuid(),
  quantity: z.union([z.string(), z.number()]),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceType: z
    .enum(["INVOICE", "DIRECT_ISSUE", "SUPPLIER_CREDIT_NOTE", "ADJUSTMENT"])
    .optional(),
  sourceId: z.string().max(128).optional().nullable(),
  referenceNumber: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  debitAccountId: z.string().uuid().optional().nullable(),
  skipJournalPosting: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(4).max(128),
});

const reverseSchema = z.object({
  action: z.literal("reverse"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  movementId: z.string().uuid(),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(4).max(128),
});

const movementActionSchema = z.union([receiptSchema, issueSchema, reverseSchema]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("inventory.view", { organizationId, companyId });
    const movements = await getStockMovementReport({
      companyId,
      itemId: url.searchParams.get("itemId") ?? undefined,
      warehouseId: url.searchParams.get("warehouseId") ?? undefined,
      startDate: url.searchParams.get("startDate") ?? undefined,
      endDate: url.searchParams.get("endDate") ?? undefined,
      limit: url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined,
    });

    return NextResponse.json({ movements, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = movementActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory movement payload.");
    }

    const d = parsed.data;
    if (d.action === "reverse") {
      const ctx = await requirePermission("inventory.adjustments.post", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const movement = await reverseStockMovement({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        movementId: d.movementId,
        reversalDate: d.reversalDate,
        reason: d.reason,
        idempotencyKey: d.idempotencyKey,
      });
      return NextResponse.json({ movement, correlationId }, { status: 201 });
    }

    if (
      d.action === "receipt" ||
      d.action === "opening_balance" ||
      d.action === "adjustment_increase" ||
      d.action === "customer_return"
    ) {
      const perm =
        d.action === "opening_balance"
          ? "inventory.opening_balances.manage"
          : d.action === "customer_return"
            ? "inventory.returns.manage"
            : d.action === "adjustment_increase"
              ? "inventory.adjustments.post"
              : "inventory.receipts.post";
      const ctx = await requirePermission(perm, {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });

      const movementType =
        d.action === "opening_balance"
          ? "OPENING_STOCK"
          : d.action === "customer_return"
            ? "CUSTOMER_RETURN"
            : d.action === "adjustment_increase"
              ? "ADJUSTMENT_INCREASE"
              : "PURCHASE_RECEIPT";

      const defaultSource =
        d.action === "opening_balance"
          ? "OPENING_BALANCE"
          : d.action === "customer_return"
            ? "CREDIT_NOTE"
            : d.action === "adjustment_increase"
              ? "ADJUSTMENT"
              : "DIRECT_RECEIPT";

      const movement = await recordStockReceipt({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        itemId: d.itemId,
        warehouseId: d.warehouseId,
        quantity: d.quantity,
        unitCost: d.unitCost,
        transactionDate: d.transactionDate,
        movementType,
        sourceType: d.sourceType ?? defaultSource,
        sourceId: d.sourceId ?? null,
        referenceNumber: d.referenceNumber ?? null,
        notes: d.notes ?? null,
        offsetAccountId: d.offsetAccountId ?? null,
        skipJournalPosting: d.skipJournalPosting,
        idempotencyKey: d.idempotencyKey,
      });
      return NextResponse.json({ movement, correlationId }, { status: 201 });
    }

    const perm =
      d.action === "supplier_return"
        ? "inventory.returns.manage"
        : d.action === "issue"
          ? "inventory.issues.post"
          : "inventory.adjustments.post";
    const ctx = await requirePermission(perm, {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });

    const movementType =
      d.action === "supplier_return"
        ? "SUPPLIER_RETURN"
        : d.action === "write_off"
          ? "WRITE_OFF"
          : d.action === "adjustment_decrease"
            ? "ADJUSTMENT_DECREASE"
            : "SALES_ISSUE";

    const defaultSource =
      d.action === "supplier_return"
        ? "SUPPLIER_CREDIT_NOTE"
        : d.action === "issue"
          ? "DIRECT_ISSUE"
          : "ADJUSTMENT";

    const movement = await recordStockIssue({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      itemId: d.itemId,
      warehouseId: d.warehouseId,
      quantity: d.quantity,
      transactionDate: d.transactionDate,
      movementType,
      sourceType: d.sourceType ?? defaultSource,
      sourceId: d.sourceId ?? null,
      referenceNumber: d.referenceNumber ?? null,
      notes: d.notes ?? null,
      debitAccountId: "debitAccountId" in d ? (d.debitAccountId ?? null) : null,
      skipJournalPosting: d.skipJournalPosting,
      idempotencyKey: d.idempotencyKey,
    });

    return NextResponse.json({ movement, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
