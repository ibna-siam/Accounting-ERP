import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getExpenseManagementReports,
  renderExpenseClaimPdfBytes,
} from "@/server/expenses/advances-reimbursements-service";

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
      const claimId = url.searchParams.get("claimId") ?? "";
      if (!claimId) {
        throw new ValidationError("claimId is required for PDF export.");
      }
      const ctx = await requirePermission("expenses.reports.export", {
        organizationId,
        companyId,
      });
      const { filename, bytes } = await renderExpenseClaimPdfBytes({
        companyId,
        companyName: ctx.company.displayName,
        claimId,
      });
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${filename}"`,
        },
      });
    }

    const startDate = url.searchParams.get("startDate") || undefined;
    const endDate = url.searchParams.get("endDate") || undefined;

    if (format === "csv") {
      await requirePermission("expenses.reports.export", { organizationId, companyId });
      const report = await getExpenseManagementReports({ companyId, startDate, endDate });
      const lines = [
        "claim_number,claim_date,employee_number,employee_name,department,cost_center,status,claimed_total,approved_total,rejected_total,recoverable_tax,settled_via_advance,reimbursed_amount,reimbursable_balance",
        ...report.claims.map(({ claim: c, employeeNumber, employeeName }) =>
          [
            c.claimNumber,
            c.claimDate,
            employeeNumber,
            employeeName,
            c.departmentCode ?? "",
            c.costCenterCode ?? "",
            c.status,
            c.claimedTotalAmount,
            c.approvedTotalAmount,
            c.rejectedTotalAmount,
            c.recoverableTaxTotal,
            c.settledViaAdvanceAmount,
            c.reimbursedAmount,
            c.reimbursableBalance,
          ]
            .map(sanitizeCsvCell)
            .join(",")
        ),
      ];

      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="expense-claims-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    await requirePermission("expenses.reports.view", { organizationId, companyId });
    const report = await getExpenseManagementReports({ companyId, startDate, endDate });
    return NextResponse.json({ ...report, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
