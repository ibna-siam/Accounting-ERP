import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { AccountingPostingService } from "@/server/accounting/posting-service";
import { requirePermission } from "@/server/auth/guards";

const lineSchema = z.object({
  accountId: z.string().uuid(),
  description: z.string().max(300).nullable().optional(),
  debitAmount: z.union([z.string(), z.number()]),
  creditAmount: z.union([z.string(), z.number()]),
  reference: z.string().max(100).nullable().optional(),
});

const createJournalSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(500),
  referenceNumber: z.string().max(80).nullable().optional(),
  sourceType: z.enum(["MANUAL", "OPENING_BALANCE", "ADJUSTMENT", "SYSTEM"]).default("MANUAL"),
  currencyCode: z.string().length(3).optional(),
  postImmediately: z.boolean().default(false),
  idempotencyKey: z.string().min(4).max(128).optional(),
  lines: z.array(lineSchema).min(2),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) throw new ValidationError("organizationId and companyId are required.");

    await requirePermission("journal_entries.view", { organizationId, companyId });
    const items = await AccountingPostingService.listJournals({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
    });
    return NextResponse.json({ items, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createJournalSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid journal entry payload.");

    if (parsed.data.postImmediately) {
      if (!parsed.data.idempotencyKey) {
        throw new ValidationError("idempotencyKey is required when posting immediately.");
      }
      const entry =
        parsed.data.sourceType === "OPENING_BALANCE"
          ? await AccountingPostingService.postOpeningBalances({
              organizationId: parsed.data.organizationId,
              companyId: parsed.data.companyId,
              transactionDate: parsed.data.transactionDate,
              idempotencyKey: parsed.data.idempotencyKey,
              lines: parsed.data.lines,
            })
          : await AccountingPostingService.postJournal({
              organizationId: parsed.data.organizationId,
              companyId: parsed.data.companyId,
              idempotencyKey: parsed.data.idempotencyKey,
              directInput: {
                transactionDate: parsed.data.transactionDate,
                description: parsed.data.description,
                referenceNumber: parsed.data.referenceNumber,
                sourceType: parsed.data.sourceType,
                currencyCode: parsed.data.currencyCode,
                lines: parsed.data.lines,
              },
            });
      return NextResponse.json({ journalEntry: entry, correlationId }, { status: 201 });
    }

    const draft = await AccountingPostingService.createDraft({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      transactionDate: parsed.data.transactionDate,
      description: parsed.data.description,
      referenceNumber: parsed.data.referenceNumber,
      sourceType: parsed.data.sourceType,
      currencyCode: parsed.data.currencyCode,
      lines: parsed.data.lines,
    });
    return NextResponse.json({ journalEntry: draft, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
