import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getBalanceSheetReport } from "@/server/reporting/financial-statements-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const asOfDate = url.searchParams.get("asOfDate") ?? new Date().toISOString().slice(0, 10);

    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    const ctx = await requirePermission("reports.balance_sheet.view", { organizationId, companyId });
    const report = await getBalanceSheetReport({
      companyId,
      companyName: ctx.company.displayName,
      currencyCode: ctx.company.baseCurrency,
      asOfDate,
    });

    return NextResponse.json({ ...report, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
