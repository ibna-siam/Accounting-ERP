import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { archiveBankAccount, getBankAccountDetail } from "@/server/banking/accounts-service";

const actionSchema = z.object({
  action: z.literal("archive"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
});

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
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("bank_accounts.view", { organizationId, companyId });
    const account = await getBankAccountDetail({ companyId, bankAccountId: id });

    return NextResponse.json({ account, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid bank account action payload.");
    }

    const ctx = await requirePermission("bank_accounts.archive", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const account = await archiveBankAccount({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      bankAccountId: id,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ account, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
