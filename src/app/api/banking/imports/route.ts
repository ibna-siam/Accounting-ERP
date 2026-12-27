import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  confirmBankStatementImport,
  listStatementImports,
  previewBankStatementCsv,
} from "@/server/banking/imports-service";

const mappingSchema = z.object({
  dateColumn: z.string().trim().min(1),
  descriptionColumn: z.string().trim().min(1),
  amountColumn: z.string().trim().optional(),
  debitColumn: z.string().trim().optional(),
  creditColumn: z.string().trim().optional(),
  referenceColumn: z.string().trim().optional(),
  externalIdColumn: z.string().trim().optional(),
  counterpartyColumn: z.string().trim().optional(),
  dateFormat: z.enum(["AUTO", "YYYY-MM-DD", "MM/DD/YYYY", "DD/MM/YYYY"]).optional(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("preview"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    bankAccountId: z.string().uuid(),
    csvText: z.string().min(1),
    mapping: mappingSchema,
  }),
  z.object({
    action: z.literal("confirm"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    bankAccountId: z.string().uuid(),
    fileName: z.string().trim().min(1).max(200),
    csvText: z.string().min(1),
    mapping: mappingSchema,
    skipDuplicates: z.boolean().optional(),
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
    const imports = await listStatementImports(companyId, url.searchParams.get("bankAccountId") ?? undefined);

    return NextResponse.json({ imports, correlationId });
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
      throw new ValidationError("Invalid bank statement import payload.");
    }

    const ctx = await requirePermission("bank_transactions.import", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    if (parsed.data.action === "preview") {
      const preview = await previewBankStatementCsv({
        companyId: parsed.data.companyId,
        bankAccountId: parsed.data.bankAccountId,
        csvText: parsed.data.csvText,
        mapping: parsed.data.mapping,
      });
      return NextResponse.json({ preview, correlationId });
    }

    const result = await confirmBankStatementImport({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      bankAccountId: parsed.data.bankAccountId,
      actorUserId: ctx.user.id,
      fileName: parsed.data.fileName,
      csvText: parsed.data.csvText,
      mapping: parsed.data.mapping,
      skipDuplicates: parsed.data.skipDuplicates,
    });

    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
