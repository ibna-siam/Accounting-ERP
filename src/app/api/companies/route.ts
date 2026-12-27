import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createCompany } from "@/server/tenancy/service";

const createCompanySchema = z.object({
  organizationId: z.string().uuid(),
  legalName: z.string().trim().min(2).max(150),
  displayName: z.string().trim().min(2).max(150),
  baseCurrency: z.string().trim().length(3).default("USD"),
  fiscalYearStartMonth: z.number().int().min(1).max(12).default(1),
  timezone: z.string().trim().min(1).max(64).default("UTC"),
  registrationNumber: z.string().trim().max(64).optional(),
  taxId: z.string().trim().max(64).optional(),
});

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createCompanySchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid company payload.");
    }
    const ctx = await requirePermission("company.create", {
      organizationId: parsed.data.organizationId,
    });
    const company = await createCompany({
      ...parsed.data,
      actorUserId: ctx.user.id,
      sessionId: ctx.session.id,
    });
    return NextResponse.json({ company, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
