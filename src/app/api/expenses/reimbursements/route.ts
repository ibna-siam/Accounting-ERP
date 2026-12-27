import { NextResponse } from "next/server";
import { z } from "zod";
import { PAYMENT_METHODS } from "@/lib/db/schema";
import { AuthorizationError, toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { requireExpenseCompanyContext } from "@/server/expenses/access";
import {
  listExpenseReimbursements,
  processExpenseReimbursement,
  reverseExpenseReimbursement,
} from "@/server/expenses/advances-reimbursements-service";

const reimbursementActionSchema = z.union([
  z.object({
    action: z.literal("process"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    employeeProfileId: z.string().uuid(),
    paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    cashBankAccountId: z.string().uuid(),
    paymentReference: z.string().trim().max(120).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    allocations: z
      .array(
        z.object({
          claimId: z.string().uuid(),
          amount: z.union([z.string(), z.number()]),
        })
      )
      .min(1),
    idempotencyKey: z.string().trim().min(4).max(128),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reimbursementId: z.string().uuid(),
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

    const ctx = await requireExpenseCompanyContext({ organizationId, companyId });
    const canViewAll =
      ctx.permissions.has("expenses.claims.view_all") ||
      ctx.permissions.has("expenses.reimbursements.process");
    if (!canViewAll && !ctx.permissions.has("expenses.claims.view_own")) {
      throw new AuthorizationError("Missing permission to view reimbursements.");
    }

    const reimbursements = await listExpenseReimbursements({
      companyId,
      actorUserId: ctx.user.id,
      canViewAll,
    });
    return NextResponse.json({ reimbursements, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = reimbursementActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid expense reimbursement payload.");
    }

    const d = parsed.data;
    if (d.action === "process") {
      const ctx = await requirePermission("expenses.reimbursements.process", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const reimbursement = await processExpenseReimbursement({
        ...d,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ reimbursement, correlationId }, { status: 201 });
    }

    if (d.action !== "reverse") {
      throw new ValidationError("Unsupported reimbursement action.");
    }
    const ctx = await requirePermission("expenses.reimbursements.reverse", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const reimbursement = await reverseExpenseReimbursement({
      ...d,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ reimbursement, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
