import { NextResponse } from "next/server";
import { z } from "zod";
import { EXPENSE_RECEIPT_CATEGORIES } from "@/lib/db/schema";
import { AuthorizationError, toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { requireExpenseCompanyContext } from "@/server/expenses/access";
import {
  getExpenseReceiptPresignedDownload,
  registerExpenseReceiptAttachment,
} from "@/server/expenses/master-storage-service";

const uploadReceiptSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  claimId: z.string().uuid(),
  claimLineId: z.string().uuid().optional().nullable(),
  documentCategory: z.enum(EXPENSE_RECEIPT_CATEGORIES).optional(),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(120),
  sizeBytes: z.number().int().positive(),
  contentFingerprint: z.string().trim().max(128).optional().nullable(),
  requestPresignedUpload: z.boolean().optional(),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    const receiptId = url.searchParams.get("receiptId") ?? "";
    if (!organizationId || !companyId || !receiptId) {
      throw new ValidationError("organizationId, companyId, and receiptId are required.");
    }

    const ctx = await requireExpenseCompanyContext({ organizationId, companyId });
    const canViewAll = ctx.permissions.has("expenses.claims.view_all");
    const canViewOwn = ctx.permissions.has("expenses.claims.view_own");
    if (!canViewAll && !canViewOwn) {
      throw new AuthorizationError("Missing permission to access expense receipts.");
    }

    const result = await getExpenseReceiptPresignedDownload({
      organizationId,
      companyId,
      actorUserId: ctx.user.id,
      canViewAll,
      receiptId,
    });
    return NextResponse.json({ ...result, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = uploadReceiptSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid expense receipt attachment payload.");
    }

    const d = parsed.data;
    const ctx = await requirePermission("expenses.claims.edit", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const result = await registerExpenseReceiptAttachment({
      ...d,
      actorUserId: ctx.user.id,
      canViewAll: ctx.permissions.has("expenses.claims.view_all"),
    });
    return NextResponse.json({ ...result, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
