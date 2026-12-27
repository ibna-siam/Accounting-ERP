import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getBudgetDetail, getBudgetVsActualReport } from "@/server/budgets/service";
import { buildCsvString } from "@/server/reporting/export-service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const budgetId = url.searchParams.get("budgetId") ?? "";
    const mode = url.searchParams.get("mode") ?? "lines"; // lines | variance
    if (!organizationId || !companyId || !budgetId) {
      throw new ValidationError("organizationId, companyId, and budgetId are required.");
    }

    await requirePermission("budgets.export", { organizationId, companyId });

    if (mode === "variance") {
      const report = await getBudgetVsActualReport({ companyId, budgetId });
      const csv = buildCsvString(
        ["AccountCode", "AccountName", "Category", "Budget", "Actual", "Variance", "Variance%", "Remaining", "Favorability", "Status"],
        report.rows.map((r) => [
          r.accountCode,
          r.accountName,
          r.accountCategory,
          r.budget,
          r.actual,
          r.variance,
          r.variancePercent ?? "",
          r.remaining,
          r.favorability,
          r.thresholdStatus,
        ])
      );
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="budget-vs-actual-${report.budget.budgetCode}.csv"`,
        },
      });
    }

    const detail = await getBudgetDetail({ companyId, budgetId });
    const csv = buildCsvString(
      ["AccountCode", "Period", "Amount", "Department", "Notes"],
      detail.lines.map((l) => [l.accountCode, l.periodKey, l.budgetAmount, l.department, l.notes ?? ""])
    );

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="budget-${detail.budgetCode}.csv"`,
      },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
