import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { AccountingPostingService } from "@/server/accounting/posting-service";

const reverseSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reversalReason: z.string().trim().min(3).max(300),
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
    const parsed = reverseSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid reversal payload.");

    const reversal = await AccountingPostingService.reverseJournal({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      journalEntryId: id,
      reversalDate: parsed.data.reversalDate,
      reversalReason: parsed.data.reversalReason,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json({ reversalEntry: reversal, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
