import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { getGeneralLedger } from "@/server/accounting/ledger-service";
import { requirePermission } from "@/server/auth/guards";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");

    await requirePermission("general_ledger.view", { organizationId, companyId });
    const journalNumStr = url.searchParams.get("journalNumber");
    const pageStr = url.searchParams.get("page");
    const pageSizeStr = url.searchParams.get("pageSize");

    const ledger = await getGeneralLedger({
      companyId,
      accountId: url.searchParams.get("accountId") ?? undefined,
      dateFrom: url.searchParams.get("dateFrom") ?? undefined,
      dateTo: url.searchParams.get("dateTo") ?? undefined,
      journalNumber: journalNumStr ? Number(journalNumStr) : undefined,
      reference: url.searchParams.get("reference") ?? undefined,
      sourceType: url.searchParams.get("sourceType") ?? undefined,
      page: pageStr ? Number(pageStr) : 1,
      pageSize: pageSizeStr ? Number(pageSizeStr) : 50,
    });
    return NextResponse.json({ ...ledger, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
