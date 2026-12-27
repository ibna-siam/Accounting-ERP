import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { listAuditTrail } from "@/server/enterprise/advanced-reporting-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") || undefined;
    if (!organizationId) throw new ValidationError("organizationId is required.");
    await requirePermission("audit.view", { organizationId, companyId: companyId ?? null });
    const logs = await listAuditTrail({ organizationId, companyId });
    return NextResponse.json({ logs, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
