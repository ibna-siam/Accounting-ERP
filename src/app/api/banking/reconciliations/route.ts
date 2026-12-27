import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createReconciliationSession,
  listReconciliations,
} from "@/server/banking/reconciliation-service";

const createReconSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  statementStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  statementEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  statementOpeningBalance: z.union([z.string().regex(/^-?\d+(\.\d{1,4})?$/), z.number()]).optional(),
  statementClosingBalance: z.union([z.string().regex(/^-?\d+(\.\d{1,4})?$/), z.number()]),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("bank_reconciliation.view", { organizationId, companyId });
    const reconciliations = await listReconciliations(
      companyId,
      url.searchParams.get("bankAccountId") ?? undefined
    );

    return NextResponse.json({ reconciliations, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createReconSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid reconciliation session payload.");
    }

    const ctx = await requirePermission("bank_reconciliation.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const reconciliation = await createReconciliationSession({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ reconciliation, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
