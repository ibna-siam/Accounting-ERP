import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { disposeFixedAsset, reverseAssetDisposal } from "@/server/fixed-assets/disposal-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("dispose"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    assetId: z.string().uuid(),
    disposalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    disposalType: z.enum(["SALE", "WRITE_OFF", "SCRAP"]),
    disposalReason: z.string().trim().min(3).max(500),
    proceeds: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]),
    proceedsAccountId: z.string().uuid().nullable().optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("reverse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    assetId: z.string().uuid(),
    reason: z.string().trim().min(3).max(500),
    reversalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
]);

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = postSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid fixed asset disposal payload.");
    }

    if (parsed.data.action === "reverse") {
      const ctx = await requirePermission("fixed_assets.disposal.reverse", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const asset = await reverseAssetDisposal({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        assetId: parsed.data.assetId,
        actorUserId: ctx.user.id,
        reason: parsed.data.reason,
        reversalDate: parsed.data.reversalDate,
        idempotencyKey: parsed.data.idempotencyKey ?? `fa-disp-rev-${parsed.data.assetId}`,
      });
      return NextResponse.json({ asset, correlationId });
    }

    const ctx = await requirePermission("fixed_assets.disposal.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const asset = await disposeFixedAsset({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      assetId: parsed.data.assetId,
      actorUserId: ctx.user.id,
      disposalDate: parsed.data.disposalDate,
      disposalType: parsed.data.disposalType,
      disposalReason: parsed.data.disposalReason,
      proceeds: parsed.data.proceeds,
      proceedsAccountId: parsed.data.proceedsAccountId,
      idempotencyKey: parsed.data.idempotencyKey ?? `fa-disp-${parsed.data.assetId}`,
    });

    return NextResponse.json({ asset, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
