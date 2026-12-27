import { NextResponse } from "next/server";
import { z } from "zod";
import { BUDGET_SCENARIOS, BUDGET_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createBudgetDraft, listBudgets } from "@/server/budgets/service";

const createBudgetSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  fiscalYear: z.number().int().min(2000).max(2100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  budgetType: z.enum(BUDGET_TYPES).optional(),
  scenario: z.enum(BUDGET_SCENARIOS).optional(),
  currencyCode: z.string().trim().length(3).optional(),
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

    await requirePermission("budgets.view", { organizationId, companyId });
    const fy = url.searchParams.get("fiscalYear");
    const list = await listBudgets({
      companyId,
      fiscalYear: fy ? Number(fy) : undefined,
      status: url.searchParams.get("status") ?? undefined,
    });

    return NextResponse.json({ budgets: list, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createBudgetSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid budget payload.");
    }

    const ctx = await requirePermission("budgets.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const budget = await createBudgetDraft({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ budget, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
