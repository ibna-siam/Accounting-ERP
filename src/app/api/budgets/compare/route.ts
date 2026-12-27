import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { compareBudgets } from "@/server/budgets/service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const baseBudgetId = url.searchParams.get("baseBudgetId") ?? "";
    const compareBudgetId = url.searchParams.get("compareBudgetId") ?? "";
    if (!organizationId || !companyId || !baseBudgetId || !compareBudgetId) {
      throw new ValidationError("organizationId, companyId, baseBudgetId, and compareBudgetId are required.");
    }

    await requirePermission("budgets.compare", { organizationId, companyId });
    const comparison = await compareBudgets({ companyId, baseBudgetId, compareBudgetId });

    return NextResponse.json({ ...comparison, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
