import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getBudgetVsActualReport } from "@/server/budgets/service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const budgetId = url.searchParams.get("budgetId") ?? "";
    const periodKey = url.searchParams.get("periodKey") ?? undefined;
    if (!organizationId || !companyId || !budgetId) {
      throw new ValidationError("organizationId, companyId, and budgetId are required.");
    }

    await requirePermission("budgets.report.view", { organizationId, companyId });
    const report = await getBudgetVsActualReport({ companyId, budgetId, periodKey });

    return NextResponse.json({ ...report, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
