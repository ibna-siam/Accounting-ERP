import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  allocateBudgetAnnualAmount,
  getBudgetDetail,
  importBudgetLinesCsv,
  reviseBudget,
  transitionBudgetLifecycle,
  upsertBudgetLines,
} from "@/server/budgets/service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert_lines"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    lines: z
      .array(
        z.object({
          accountId: z.string().uuid(),
          periodKey: z.string().regex(/^\d{4}-\d{2}$/),
          department: z.string().max(120).optional(),
          budgetAmount: z.union([z.string().regex(/^-?\d+(\.\d{1,4})?$/), z.number()]),
          notes: z.string().max(500).nullable().optional(),
        })
      )
      .min(1),
  }),
  z.object({
    action: z.literal("allocate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    accountId: z.string().uuid(),
    department: z.string().max(120).optional(),
    annualAmount: z.union([z.string().regex(/^-?\d+(\.\d{1,4})?$/), z.number()]),
    method: z.enum(["EQUAL", "PERCENTAGE", "SEASONAL"]),
    percentages: z.array(z.union([z.string(), z.number()])).optional(),
    weights: z.array(z.union([z.string(), z.number()])).optional(),
  }),
  z.object({
    action: z.enum(["submit", "approve", "reject", "publish", "archive"]),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("revise"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    revisionReason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("import_csv"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    csvText: z.string().min(1),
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

    await requirePermission("budgets.view", { organizationId, companyId });
    const budget = await getBudgetDetail({ companyId, budgetId: id });

    return NextResponse.json({ budget, correlationId });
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
      throw new ValidationError("Invalid budget action payload.");
    }

    if (parsed.data.action === "upsert_lines") {
      const ctx = await requirePermission("budgets.update", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const budget = await upsertBudgetLines({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        budgetId: id,
        actorUserId: ctx.user.id,
        lines: parsed.data.lines,
      });
      return NextResponse.json({ budget, correlationId });
    }

    if (parsed.data.action === "allocate") {
      const ctx = await requirePermission("budgets.update", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const budget = await allocateBudgetAnnualAmount({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        budgetId: id,
        accountId: parsed.data.accountId,
        department: parsed.data.department,
        annualAmount: parsed.data.annualAmount,
        method: parsed.data.method,
        percentages: parsed.data.percentages,
        weights: parsed.data.weights,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ budget, correlationId });
    }

    if (parsed.data.action === "revise") {
      const ctx = await requirePermission("budgets.revise", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const revised = await reviseBudget({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        sourceBudgetId: id,
        revisionReason: parsed.data.revisionReason,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ budget: revised, correlationId }, { status: 201 });
    }

    if (parsed.data.action === "import_csv") {
      const ctx = await requirePermission("budgets.import", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const budget = await importBudgetLinesCsv({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        budgetId: id,
        csvText: parsed.data.csvText,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ budget, correlationId });
    }

    const permMap = {
      submit: "budgets.submit",
      approve: "budgets.approve",
      reject: "budgets.reject",
      publish: "budgets.publish",
      archive: "budgets.archive",
    } as const;

    const statusMap = {
      submit: "SUBMITTED",
      approve: "APPROVED",
      reject: "REJECTED",
      publish: "PUBLISHED",
      archive: "ARCHIVED",
    } as const;

    const ctx = await requirePermission(permMap[parsed.data.action], {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const budget = await transitionBudgetLifecycle({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      budgetId: id,
      actorUserId: ctx.user.id,
      nextStatus: statusMap[parsed.data.action],
      reason: parsed.data.reason,
    });

    return NextResponse.json({ budget, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
