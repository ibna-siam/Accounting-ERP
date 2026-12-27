import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getManagementAnalyticsReport } from "@/server/reporting/financial-statements-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const today = new Date().toISOString().slice(0, 10);
    const dateFrom = url.searchParams.get("dateFrom") ?? `${today.slice(0, 4)}-01-01`;
    const dateTo = url.searchParams.get("dateTo") ?? today;

    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    const ctx = await requirePermission("reports.view", { organizationId, companyId });
    const report = await getManagementAnalyticsReport({
      companyId,
      companyName: ctx.company.displayName,
      currencyCode: ctx.company.baseCurrency,
      dateFrom,
      dateTo,
    });

    return NextResponse.json({ ...report, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
