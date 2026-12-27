import { NextResponse } from "next/server";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { exportContactsCsv } from "@/server/contacts/service";

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("contacts.export", { organizationId, companyId });

    const role = url.searchParams.get("role") as "CUSTOMER" | "SUPPLIER" | "BOTH" | "OTHER" | undefined;
    const csv = await exportContactsCsv({
      companyId,
      role: role || undefined,
      status: (url.searchParams.get("status") as "ACTIVE" | "ARCHIVED" | "ALL") || "ACTIVE",
      search: url.searchParams.get("search") ?? undefined,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="contacts-${role?.toLowerCase() ?? "all"}.csv"`,
        "X-Request-Id": correlationId,
      },
    });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
