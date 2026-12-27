import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getAccountsPayableSummary } from "@/server/purchases/ap-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const asOfDate = url.searchParams.get("asOfDate") ?? undefined;
    const supplierId = url.searchParams.get("supplierId") ?? undefined;
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("accounts_payable.view", { organizationId, companyId });
    const summary = await getAccountsPayableSummary({ companyId, asOfDate, supplierId });

    return NextResponse.json({ ...summary, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
