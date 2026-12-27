import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { listWithholdingTransactions } from "@/server/tax/configuration-withholding-service";
import {
  getTaxGlReconciliation,
  listTaxAdjustments,
  listTaxTransactions,
  listVatGstReturns,
  renderVatReturnPdfBytes,
} from "@/server/tax/register-returns-service";

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const format = (url.searchParams.get("format") ?? "json").toLowerCase();
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    if (format === "pdf") {
      const returnId = url.searchParams.get("returnId") ?? "";
      if (!returnId) {
        throw new ValidationError("returnId is required for PDF export.");
      }
      const ctx = await requirePermission("tax.export", { organizationId, companyId });
      const { filename, bytes } = await renderVatReturnPdfBytes({
        companyId,
        companyName: ctx.company.displayName,
        returnId,
      });
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${filename}"`,
        },
      });
    }

    if (format === "csv") {
      await requirePermission("tax.export", { organizationId, companyId });
      const direction = url.searchParams.get("direction") || undefined;
      const startDate = url.searchParams.get("startDate") || undefined;
      const endDate = url.searchParams.get("endDate") || undefined;
      const rows = await listTaxTransactions({ companyId, direction, startDate, endDate });

      const lines = [
        "reporting_date,transaction_date,direction,tax_code,tax_category,source_type,source_number,treatment,taxable_amount,tax_amount,recoverable_tax,non_recoverable_tax,is_reversed",
        ...rows.map((r) =>
          [
            r.reportingDate,
            r.transactionDate,
            r.direction,
            r.taxCode,
            r.taxCategory,
            r.sourceType,
            r.sourceNumber,
            r.taxTreatment,
            r.taxableAmount,
            r.taxAmount,
            r.recoverableTaxAmount,
            r.nonRecoverableTaxAmount,
            r.isReversed ? "true" : "false",
          ]
            .map(sanitizeCsvCell)
            .join(",")
        ),
      ];

      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="tax-register-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    await requirePermission("tax.reports.view", { organizationId, companyId });
    const [reconciliation, adjustments, withholding, returns] = await Promise.all([
      getTaxGlReconciliation(companyId),
      listTaxAdjustments(companyId),
      listWithholdingTransactions(companyId),
      listVatGstReturns(companyId),
    ]);

    return NextResponse.json({
      reconciliation,
      adjustments,
      withholding,
      returns,
      correlationId,
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
