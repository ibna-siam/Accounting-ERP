import { NextResponse } from "next/server";
import { z } from "zod";
import { BUDGET_CONTROL_MODES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getOrInitBudgetSettings,
  listBudgetOverrides,
  updateBudgetSettings,
} from "@/server/budgets/control-service";

const updateSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  defaultFrequency: z.enum(["MONTHLY", "ANNUAL"]).optional(),
  warningThresholdPercent: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]).optional(),
  criticalThresholdPercent: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]).optional(),
  controlMode: z.enum(BUDGET_CONTROL_MODES).optional(),
  requireApproval: z.boolean().optional(),
  allowSelfApproval: z.boolean().optional(),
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

    await requirePermission("budgets.control.view", { organizationId, companyId });
    const [settings, overrides] = await Promise.all([
      getOrInitBudgetSettings(companyId),
      listBudgetOverrides(companyId),
    ]);

    return NextResponse.json({ settings, overrides, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid budget control settings payload.");
    }

    const ctx = await requirePermission("budgets.control.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const settings = await updateBudgetSettings({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ settings, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
