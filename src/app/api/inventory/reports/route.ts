import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getCogsReport,
  getInventoryAgingReport,
  getInventoryGlReconciliation,
  getInventorySummary,
  getInventoryValuationReport,
  getReorderReport,
  getStockOnHandReport,
} from "@/server/inventory/reporting-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const type = url.searchParams.get("type") ?? "summary";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    const perm =
      type === "reconciliation" ? "inventory.reconciliation.view" : "inventory.reports.view";
    await requirePermission(perm, { organizationId, companyId });

    const warehouseId = url.searchParams.get("warehouseId") ?? undefined;
    const itemId = url.searchParams.get("itemId") ?? undefined;
    const startDate = url.searchParams.get("startDate") ?? undefined;
    const endDate = url.searchParams.get("endDate") ?? undefined;
    const asOfDate = url.searchParams.get("asOfDate") ?? undefined;

    switch (type) {
      case "summary":
        return NextResponse.json({
          report: await getInventorySummary(companyId),
          correlationId,
        });
      case "stock_on_hand":
        return NextResponse.json({
          rows: await getStockOnHandReport({ companyId, warehouseId, itemId }),
          correlationId,
        });
      case "valuation":
        return NextResponse.json({
          report: await getInventoryValuationReport({ companyId, warehouseId }),
          correlationId,
        });
      case "aging":
        return NextResponse.json({
          report: await getInventoryAgingReport({ companyId, asOfDate }),
          correlationId,
        });
      case "reorder":
        return NextResponse.json({
          rows: await getReorderReport(companyId),
          correlationId,
        });
      case "reconciliation":
        return NextResponse.json({
          report: await getInventoryGlReconciliation(companyId),
          correlationId,
        });
      case "cogs":
        return NextResponse.json({
          report: await getCogsReport({ companyId, startDate, endDate }),
          correlationId,
        });
      default:
        throw new ValidationError(`Unsupported inventory report type: ${type}`);
    }
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
