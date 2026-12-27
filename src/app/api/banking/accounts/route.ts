import { NextResponse } from "next/server";
import { z } from "zod";
import { BANK_ACCOUNT_TYPES } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createBankAccount, listBankAccounts } from "@/server/banking/accounts-service";

const createBankAccountSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  accountName: z.string().trim().min(1).max(160),
  bankName: z.string().trim().min(1).max(160),
  accountHolderName: z.string().trim().max(160).nullable().optional(),
  accountNumber: z.string().trim().max(64).nullable().optional(),
  branchName: z.string().trim().max(160).nullable().optional(),
  routingNumber: z.string().trim().max(64).nullable().optional(),
  accountType: z.enum(BANK_ACCOUNT_TYPES).optional(),
  currencyCode: z.string().trim().length(3).optional(),
  openingBalance: z.union([z.string().regex(/^-?\d+(\.\d{1,4})?$/), z.number()]).optional(),
  openingBalanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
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

    await requirePermission("bank_accounts.view", { organizationId, companyId });
    const accounts = await listBankAccounts(companyId);

    return NextResponse.json({ accounts, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createBankAccountSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid bank account payload.");
    }

    const ctx = await requirePermission("bank_accounts.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const account = await createBankAccount({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ account, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
