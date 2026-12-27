import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthorizationError, toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { requireExpenseCompanyContext } from "@/server/expenses/access";
import {
  getExpenseClaimDetail,
  postApprovedExpenseClaim,
  reversePostedExpenseClaim,
  reviewExpenseClaim,
  submitExpenseClaim,
  withdrawOrCancelExpenseClaim,
} from "@/server/expenses/claims-service";

const claimTransitionSchema = z.union([
  z.object({
    action: z.literal("submit"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    policyExceptionReason: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.enum(["withdraw", "cancel"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("approve"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    comments: z.string().trim().max(500).optional().nullable(),
    lineApprovals: z
      .array(
        z.object({
          lineId: z.string().uuid(),
          approvedAmount: z.union([z.string(), z.number()]),
        })
      )
      .optional(),
  }),
  z.object({
    action: z.literal("reject"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("post"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    postingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    budgetOverrideReason: z.string().trim().max(500).optional().nullable(),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(3).max(500),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
]);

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

    const ctx = await requireExpenseCompanyContext({ organizationId, companyId });
    const canViewAll = ctx.permissions.has("expenses.claims.view_all");
    const canViewOwn = ctx.permissions.has("expenses.claims.view_own");
    if (!canViewAll && !canViewOwn) {
      throw new AuthorizationError("Missing permission to view expense claim details.");
    }

    const detail = await getExpenseClaimDetail({
      companyId,
      claimId: id,
      actorUserId: ctx.user.id,
      canViewAll,
    });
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
    const parsed = claimTransitionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid expense claim action payload.");
    }

    const d = parsed.data;
    if (d.action === "submit") {
      const ctx = await requirePermission("expenses.claims.submit", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const claim = await submitExpenseClaim({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        canViewAll: ctx.permissions.has("expenses.claims.view_all"),
        claimId: id,
        policyExceptionReason: d.policyExceptionReason,
      });
      return NextResponse.json({ claim, correlationId });
    }

    if (d.action === "withdraw" || d.action === "cancel") {
      const ctx = await requirePermission("expenses.claims.withdraw", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const claim = await withdrawOrCancelExpenseClaim({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        canViewAll: ctx.permissions.has("expenses.claims.view_all"),
        claimId: id,
        action: d.action,
        reason: d.reason,
      });
      return NextResponse.json({ claim, correlationId });
    }

    if (d.action === "approve") {
      const ctx = await requirePermission("expenses.claims.approve", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const result = await reviewExpenseClaim({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        claimId: id,
        decision: "APPROVE",
        comments: d.comments,
        lineApprovals: d.lineApprovals,
      });
      return NextResponse.json({ ...result, correlationId });
    }

    if (d.action === "reject") {
      const ctx = await requirePermission("expenses.claims.reject", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const claim = await reviewExpenseClaim({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        claimId: id,
        decision: "REJECT",
        comments: d.reason,
      });
      return NextResponse.json({ claim, correlationId });
    }

    if (d.action === "post") {
      const ctx = await requirePermission("expenses.claims.post", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const claim = await postApprovedExpenseClaim({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        canOverrideBudget: ctx.permissions.has("budgets.control.override"),
        claimId: id,
        postingDate: d.postingDate,
        budgetOverrideReason: d.budgetOverrideReason,
        idempotencyKey: d.idempotencyKey,
      });
      return NextResponse.json({ claim, correlationId });
    }

    if (d.action !== "reverse") {
      throw new ValidationError("Unsupported expense claim action.");
    }
    const ctx = await requirePermission("expenses.claims.post", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const claim = await reversePostedExpenseClaim({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      claimId: id,
      reversalDate: d.reversalDate,
      reason: d.reason,
      idempotencyKey: d.idempotencyKey,
    });
    return NextResponse.json({ claim, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
