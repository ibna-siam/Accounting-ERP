import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { generateAndStoreInvoicePdf } from "@/server/sales/pdf-service";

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
    const download = url.searchParams.get("download") === "1";

    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    const ctx = await requirePermission("invoices.export", { organizationId, companyId });
    const result = await generateAndStoreInvoicePdf({
      organizationId,
      companyId,
      companyName: ctx.company.displayName,
      invoiceId: id,
      actorUserId: ctx.user.id,
    });

    if (!download && result.stored && result.downloadUrl) {
      return NextResponse.json({
        fileName: result.fileName,
        stored: true,
        downloadUrl: result.downloadUrl,
        correlationId,
      });
    }

    return new NextResponse(Buffer.from(result.bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${result.fileName}"`,
        "X-Correlation-Id": correlationId,
      },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
