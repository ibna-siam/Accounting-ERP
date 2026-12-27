import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createBankTransfer,
  listBankTransfers,
  reverseBankTransfer,
} from "@/server/banking/transfers-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    sourceBankAccountId: z.string().uuid(),
    destinationBankAccountId: z.string().uuid(),
    transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
    reference: z.string().trim().max(80).nullable().optional(),
    description: z.string().trim().min(1).max(300),
    notes: z.string().max(2000).nullable().optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    transferId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("bank_transactions.view", { organizationId, companyId });
    const transfers = await listBankTransfers(companyId);

    return NextResponse.json({ transfers, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid bank transfer payload.");
    }

    if (parsed.data.action === "reverse") {
      const ctx = await requirePermission("bank_transactions.post", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const transfer = await reverseBankTransfer({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        transferId: parsed.data.transferId,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
        reversalDate: parsed.data.reversalDate,
        idempotencyKey: parsed.data.idempotencyKey ?? `trf-rev-${parsed.data.transferId}`,
      });
      return NextResponse.json({ transfer, correlationId });
    }

    const ctx = await requirePermission("bank_transactions.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const transfer = await createBankTransfer({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      sourceBankAccountId: parsed.data.sourceBankAccountId,
      destinationBankAccountId: parsed.data.destinationBankAccountId,
      transferDate: parsed.data.transferDate,
      amount: parsed.data.amount,
      reference: parsed.data.reference,
      description: parsed.data.description,
      notes: parsed.data.notes,
      idempotencyKey: parsed.data.idempotencyKey ?? `trf-${correlationId}`,
    });

    return NextResponse.json({ transfer, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
