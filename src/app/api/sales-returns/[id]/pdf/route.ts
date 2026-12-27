import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { renderSalesReturnPdf } from "@/server/sales-returns/reporting-pdf-service";

const VALID_TYPES = [
  "RMA_AUTHORIZATION",
  "RETURN_RECEIPT",
  "INSPECTION_REPORT",
  "REFUND_CONFIRMATION",
] as const;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const rawType = (url.searchParams.get("docType") ?? "RMA_AUTHORIZATION").toUpperCase();
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }
    if (!(VALID_TYPES as readonly string[]).includes(rawType)) {
      throw new ValidationError("Invalid docType parameter.");
    }

    const ctx = await requirePermission("sales_returns.view", { organizationId, companyId });
    const { filename, bytes } = await renderSalesReturnPdf({
      companyId,
      companyName: ctx.company.displayName,
      returnId: id,
      docType: rawType as (typeof VALID_TYPES)[number],
    });

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
      },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
