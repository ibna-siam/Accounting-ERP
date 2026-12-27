import { NextResponse } from "next/server";
import { z } from "zod";
import { TAX_TREATMENTS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createSupplierCreditNoteDraft,
  issueSupplierCreditNote,
  listSupplierCreditNotes,
} from "@/server/purchases/credit-notes-service";

const lineSchema = z.object({
  description: z.string().trim().min(1).max(300),
  quantity: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
  unitPrice: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]),
  taxRateId: z.string().uuid().nullable().optional(),
  taxRatePercent: z.union([z.string(), z.number()]).optional(),
  expenseAccountId: z.string().uuid(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    originalBillId: z.string().uuid(),
    supplierReference: z.string().trim().max(80).nullable().optional(),
    issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(3).max(500),
    taxTreatment: z.enum(TAX_TREATMENTS).optional(),
    lines: z.array(lineSchema).min(1),
  }),
  z.object({
    action: z.literal("issue"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    creditNoteId: z.string().uuid(),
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

    await requirePermission("supplier_credit_notes.view", { organizationId, companyId });
    const creditNotes = await listSupplierCreditNotes(companyId);

    return NextResponse.json({ creditNotes, correlationId });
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
      throw new ValidationError("Invalid supplier credit note payload.");
    }

    if (parsed.data.action === "issue") {
      const ctx = await requirePermission("supplier_credit_notes.issue", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const creditNote = await issueSupplierCreditNote({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        creditNoteId: parsed.data.creditNoteId,
        actorUserId: ctx.user.id,
        idempotencyKey: parsed.data.idempotencyKey ?? `scn-issue-${parsed.data.creditNoteId}`,
      });
      return NextResponse.json({ creditNote, correlationId });
    }

    const ctx = await requirePermission("supplier_credit_notes.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const creditNote = await createSupplierCreditNoteDraft({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      actorUserId: ctx.user.id,
      originalBillId: parsed.data.originalBillId,
      supplierReference: parsed.data.supplierReference,
      issueDate: parsed.data.issueDate,
      reason: parsed.data.reason,
      taxTreatment: parsed.data.taxTreatment,
      lines: parsed.data.lines,
    });
    return NextResponse.json({ creditNote, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
