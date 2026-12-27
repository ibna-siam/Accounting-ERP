import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  getAdvancedFinancialOverview,
  upsertComplianceChecklistItem,
  upsertRetentionPolicy,
} from "@/server/enterprise/advanced-reporting-service";

const complianceActionSchema = z.union([
  z.object({
    action: z.literal("add_checklist"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    periodKey: z.string().trim().min(4).max(32),
    itemCode: z.string().trim().min(2).max(40),
    title: z.string().trim().min(2).max(200),
    category: z.enum(["PERIOD_CLOSE", "TAX", "PAYROLL", "AUDIT"]).optional(),
    status: z.enum(["PENDING", "COMPLETE", "NOT_APPLICABLE"]).optional(),
    evidenceReference: z.string().trim().max(240).optional().nullable(),
  }),
  z.object({
    action: z.literal("add_retention"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    documentType: z.string().trim().min(2).max(60),
    retentionYears: z.number().int().min(1).max(30),
    notes: z.string().trim().max(300).optional().nullable(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");
    await requirePermission("compliance.view", { organizationId, companyId });
    const data = await getAdvancedFinancialOverview(companyId);
    return NextResponse.json({ ...data, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = complianceActionSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid compliance payload.");
    const d = parsed.data;
    const ctx = await requirePermission("compliance.manage", { organizationId: d.organizationId, companyId: d.companyId });
    if (d.action === "add_checklist") {
      const checklist = await upsertComplianceChecklistItem({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ checklist, correlationId }, { status: 201 });
    }
    const policy = await upsertRetentionPolicy({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ policy, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
