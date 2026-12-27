import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  listWithholdingTransactions,
  recordWithholdingTransaction,
} from "@/server/tax/configuration-withholding-service";

const recordWhtSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  whtCodeId: z.string().uuid(),
  direction: z.enum(["PAYABLE", "RECEIVABLE"]),
  contactId: z.string().uuid(),
  offsetAccountId: z.string().uuid(),
  sourceType: z.string().trim().max(64).optional(),
  sourceId: z.string().trim().max(64).optional().nullable(),
  certificateNumber: z.string().trim().max(80).optional().nullable(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  grossAmount: z.union([z.string(), z.number()]),
  idempotencyKey: z.string().trim().min(4).max(128),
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

    await requirePermission("tax.view", { organizationId, companyId });
    const transactions = await listWithholdingTransactions(companyId);
    return NextResponse.json({ transactions, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = recordWhtSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid withholding tax transaction payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("tax.withholding.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const transaction = await recordWithholdingTransaction({
      ...d,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ transaction, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
