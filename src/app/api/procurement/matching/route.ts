import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  resolveMatchingException,
  runThreeWayMatch,
} from "@/server/procurement/orders-receipts-service";
import {
  getMatchingExceptionsReport,
  getOpenPurchaseOrdersReport,
  getProcurementSummary,
  getSupplierPerformanceReport,
} from "@/server/procurement/reporting-service";

const matchActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("evaluate"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    poId: z.string().uuid(),
    billId: z.string().uuid(),
    grnId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("resolve_exception"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    matchId: z.string().uuid(),
    reason: z.string().trim().min(5).max(500),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const report = url.searchParams.get("report");
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    if (report === "summary") {
      await requirePermission("procurement.reports.view", { organizationId, companyId });
      return NextResponse.json({
        summary: await getProcurementSummary(companyId),
        openOrders: await getOpenPurchaseOrdersReport(companyId),
        supplierPerformance: await getSupplierPerformanceReport(companyId),
        correlationId,
      });
    }

    await requirePermission("procurement.matching.view", { organizationId, companyId });
    const matches = await getMatchingExceptionsReport(companyId);
    return NextResponse.json({ matches, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = matchActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid three-way matching payload.");
    }

    const d = parsed.data;
    if (d.action === "resolve_exception") {
      const ctx = await requirePermission("procurement.matching.override", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const match = await resolveMatchingException({
        organizationId: d.organizationId,
        companyId: d.companyId,
        actorUserId: ctx.user.id,
        matchId: d.matchId,
        reason: d.reason,
      });
      return NextResponse.json({ match, correlationId });
    }

    const ctx = await requirePermission("procurement.matching.resolve", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const match = await runThreeWayMatch({
      organizationId: d.organizationId,
      companyId: d.companyId,
      actorUserId: ctx.user.id,
      poId: d.poId,
      billId: d.billId,
      grnId: d.grnId ?? null,
    });
    return NextResponse.json({ match, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
