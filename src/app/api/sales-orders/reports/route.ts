import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getActiveReservationsReport,
  getSalesOrderSummary,
  getShipmentsReport,
} from "@/server/sales-orders/reporting-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("sales_orders.reports.view", { organizationId, companyId });
    const [summary, reservations, shipments] = await Promise.all([
      getSalesOrderSummary(companyId),
      getActiveReservationsReport(companyId),
      getShipmentsReport(companyId),
    ]);

    return NextResponse.json({ summary, reservations, shipments, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
