import { NextResponse } from "next/server";
import { z } from "zod";
import { ADVANCE_SETTLEMENT_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createEmployeeAdvanceRequest,
  disburseEmployeeAdvance,
  listEmployeeAdvances,
  reviewEmployeeAdvance,
  settleEmployeeAdvance,
} from "@/server/expenses/advances-reimbursements-service";

const advanceActionSchema = z.union([
  z.object({
    action: z.literal("request"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    employeeProfileId: z.string().uuid().optional().nullable(),
    requestDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expectedSettlementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    businessPurpose: z.string().trim().min(3).max(300),
    requestedAmount: z.union([z.string(), z.number()]),
    submitImmediately: z.boolean().optional(),
  }),
  z.object({
    action: z.enum(["submit", "approve", "reject", "cancel"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    advanceId: z.string().uuid(),
    approvedAmount: z.union([z.string(), z.number()]).optional().nullable(),
    reason: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("disburse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    advanceId: z.string().uuid(),
    cashBankAccountId: z.string().uuid(),
    disbursementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    paymentReference: z.string().trim().max(120).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("settle"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    advanceId: z.string().uuid(),
    settlementType: z.enum(ADVANCE_SETTLEMENT_TYPES),
    claimId: z.string().uuid().optional().nullable(),
    cashBankAccountId: z.string().uuid().optional().nullable(),
    settlementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.union([z.string(), z.number()]),
    notes: z.string().trim().max(500).optional().nullable(),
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

    const ctx = await requirePermission("expenses.advances.manage", {
      organizationId,
      companyId,
    });
    const advances = await listEmployeeAdvances({
      companyId,
      actorUserId: ctx.user.id,
      canViewAll: ctx.permissions.has("expenses.claims.view_all"),
      employeeProfileId: url.searchParams.get("employeeProfileId") || undefined,
      status: url.searchParams.get("status") || undefined,
    });

    return NextResponse.json({ advances, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = advanceActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid employee advance payload.");
    }

    const d = parsed.data;
    if (d.action === "request") {
      const ctx = await requirePermission("expenses.advances.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const advance = await createEmployeeAdvanceRequest({
        ...d,
        actorUserId: ctx.user.id,
        canManageForOthers:
          ctx.permissions.has("expenses.claims.view_all") ||
          ctx.permissions.has("expenses.profiles.manage"),
      });
      return NextResponse.json({ advance, correlationId }, { status: 201 });
    }

    if (
      d.action === "submit" ||
      d.action === "approve" ||
      d.action === "reject" ||
      d.action === "cancel"
    ) {
      const perm =
        d.action === "approve" || d.action === "reject"
          ? "expenses.advances.approve"
          : "expenses.advances.manage";
      const ctx = await requirePermission(perm, {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const advance = await reviewEmployeeAdvance({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        advanceId: d.advanceId,
        action: d.action,
        approvedAmount: d.approvedAmount,
        reason: d.reason,
      });
      return NextResponse.json({ advance, correlationId });
    }

    if (d.action === "disburse") {
      const ctx = await requirePermission("expenses.advances.disburse", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const advance = await disburseEmployeeAdvance({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ advance, correlationId });
    }

    if (d.action !== "settle") {
      throw new ValidationError("Unsupported employee advance action.");
    }
    const ctx = await requirePermission("expenses.advances.settle", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const settlement = await settleEmployeeAdvance({
      ...d,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ settlement, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
