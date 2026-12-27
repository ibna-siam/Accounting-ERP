import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  categorizeAndPostStatementTransaction,
  excludeStatementTransaction,
  getSuggestedMatchesForStatementTx,
  matchStatementTransaction,
  unmatchStatementTransaction,
} from "@/server/banking/matching-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("match"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    journalLineId: z.string().uuid(),
    matchReason: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal("unmatch"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("exclude"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("post"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    counterpartAccountId: z.string().uuid(),
    description: z.string().trim().max(300).optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
]);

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

    await requirePermission("bank_transactions.view", { organizationId, companyId });
    const candidates = await getSuggestedMatchesForStatementTx({
      companyId,
      statementTransactionId: id,
      dateToleranceDays: Number(url.searchParams.get("dateToleranceDays") ?? 5),
    });

    return NextResponse.json({ candidates, correlationId });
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
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid bank transaction matching payload.");
    }

    if (parsed.data.action === "match") {
      const ctx = await requirePermission("bank_transactions.match", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const match = await matchStatementTransaction({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        statementTransactionId: id,
        journalLineId: parsed.data.journalLineId,
        actorUserId: ctx.user.id,
        matchReason: parsed.data.matchReason,
      });
      return NextResponse.json({ match, correlationId });
    }

    if (parsed.data.action === "unmatch") {
      const ctx = await requirePermission("bank_transactions.unmatch", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const transaction = await unmatchStatementTransaction({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        statementTransactionId: id,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ transaction, correlationId });
    }

    if (parsed.data.action === "exclude") {
      const ctx = await requirePermission("bank_transactions.exclude", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const transaction = await excludeStatementTransaction({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        statementTransactionId: id,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ transaction, correlationId });
    }

    const ctx = await requirePermission("bank_transactions.post", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const result = await categorizeAndPostStatementTransaction({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      statementTransactionId: id,
      counterpartAccountId: parsed.data.counterpartAccountId,
      description: parsed.data.description,
      actorUserId: ctx.user.id,
      idempotencyKey: parsed.data.idempotencyKey ?? `bank-post-${id}`,
    });
    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
