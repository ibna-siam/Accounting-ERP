import { NextResponse } from "next/server";
import { z } from "zod";
import {
  EXPENSE_LINE_TYPES,
  EXPENSE_PAYMENT_METHODS,
  TAX_TREATMENTS,
} from "@/lib/db/schema";
import { AuthorizationError, toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { requireExpenseCompanyContext } from "@/server/expenses/access";
import {
  createExpenseClaimDraft,
  listExpenseClaims,
} from "@/server/expenses/claims-service";

const createClaimSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  employeeProfileId: z.string().uuid().optional().nullable(),
  policyId: z.string().uuid().optional().nullable(),
  claimDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expensePeriodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  expensePeriodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  businessPurpose: z.string().trim().min(3).max(300),
  description: z.string().trim().max(600).optional().nullable(),
  policyExceptionReason: z.string().trim().max(500).optional().nullable(),
  lines: z
    .array(
      z.object({
        expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        categoryId: z.string().uuid(),
        lineType: z.enum(EXPENSE_LINE_TYPES).optional(),
        merchantName: z.string().trim().max(160).optional().nullable(),
        description: z.string().trim().min(2).max(300),
        paymentMethod: z.enum(EXPENSE_PAYMENT_METHODS).optional(),
        costCenterCode: z.string().trim().max(60).optional().nullable(),
        amountBeforeTax: z.union([z.string(), z.number()]).optional(),
        taxCodeId: z.string().uuid().optional().nullable(),
        taxTreatment: z.enum(TAX_TREATMENTS).optional(),
        mileageStartLocation: z.string().trim().max(120).optional().nullable(),
        mileageEndLocation: z.string().trim().max(120).optional().nullable(),
        mileageDistance: z.union([z.string(), z.number()]).optional().nullable(),
        perDiemStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
        perDiemEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
        perDiemDays: z.union([z.string(), z.number()]).optional().nullable(),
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

    const ctx = await requireExpenseCompanyContext({ organizationId, companyId });
    const canViewAll = ctx.permissions.has("expenses.claims.view_all");
    const canViewOwn = ctx.permissions.has("expenses.claims.view_own");
    if (!canViewAll && !canViewOwn) {
      throw new AuthorizationError("Missing permission to view expense claims.");
    }

    const claims = await listExpenseClaims({
      companyId,
      actorUserId: ctx.user.id,
      canViewAll,
      onlyMine: url.searchParams.get("onlyMine") === "true",
      employeeProfileId: url.searchParams.get("employeeProfileId") || undefined,
      status: url.searchParams.get("status") || undefined,
      departmentCode: url.searchParams.get("departmentCode") || undefined,
      costCenterCode: url.searchParams.get("costCenterCode") || undefined,
      startDate: url.searchParams.get("startDate") || undefined,
      endDate: url.searchParams.get("endDate") || undefined,
    });

    return NextResponse.json({ claims, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createClaimSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid expense claim draft payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("expenses.claims.create", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const claim = await createExpenseClaimDraft({
      ...d,
      actorUserId: ctx.user.id,
      canManageForOthers:
        ctx.permissions.has("expenses.claims.view_all") ||
        ctx.permissions.has("expenses.profiles.manage"),
    });
    return NextResponse.json({ claim, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
