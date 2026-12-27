import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { AccountingPostingService } from "@/server/accounting/posting-service";

const postSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  idempotencyKey: z.string().min(4).max(128),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid journal post payload.");

    const posted = await AccountingPostingService.postJournal({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      journalEntryId: id,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json({ journalEntry: posted, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
