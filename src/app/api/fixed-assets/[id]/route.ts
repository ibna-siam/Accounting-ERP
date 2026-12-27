import { NextResponse } from "next/server";
import { z } from "zod";
import { DEPRECIATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  adjustAssetDepreciationConfig,
  capitalizeFixedAsset,
  getFixedAssetDetail,
  transferFixedAsset,
} from "@/server/fixed-assets/assets-service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("capitalize"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    capitalizationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mode: z.enum(["FROM_SUPPLIER_BILL", "DIRECT_ACQUISITION"]),
    creditAccountId: z.string().uuid().nullable().optional(),
    idempotencyKey: z.string().trim().min(4).max(128).optional(),
  }),
  z.object({
    action: z.literal("transfer"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    toLocation: z.string().max(160).nullable().optional(),
    toDepartment: z.string().max(160).nullable().optional(),
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("adjust"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: z.string().trim().min(3).max(500),
    usefulLifeMonths: z.number().int().positive().max(1200).optional(),
    residualValue: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]).optional(),
    depreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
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

    await requirePermission("fixed_assets.view", { organizationId, companyId });
    const asset = await getFixedAssetDetail({ companyId, assetId: id });

    return NextResponse.json({ asset, correlationId });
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
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid fixed asset action payload.");
    }

    if (parsed.data.action === "capitalize") {
      const ctx = await requirePermission("fixed_assets.acquisition.capitalize", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const asset = await capitalizeFixedAsset({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        assetId: id,
        actorUserId: ctx.user.id,
        capitalizationDate: parsed.data.capitalizationDate,
        mode: parsed.data.mode,
        creditAccountId: parsed.data.creditAccountId,
        idempotencyKey: parsed.data.idempotencyKey ?? `fa-cap-${id}`,
      });
      return NextResponse.json({ asset, correlationId });
    }

    if (parsed.data.action === "transfer") {
      const ctx = await requirePermission("fixed_assets.transfer.manage", {
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
      });
      const transfer = await transferFixedAsset({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        assetId: id,
        actorUserId: ctx.user.id,
        toLocation: parsed.data.toLocation,
        toDepartment: parsed.data.toDepartment,
        effectiveDate: parsed.data.effectiveDate,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ transfer, correlationId }, { status: 201 });
    }

    const ctx = await requirePermission("fixed_assets.adjustments.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });
    const adjustment = await adjustAssetDepreciationConfig({
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
      assetId: id,
      actorUserId: ctx.user.id,
      effectiveDate: parsed.data.effectiveDate,
      reason: parsed.data.reason,
      usefulLifeMonths: parsed.data.usefulLifeMonths,
      residualValue: parsed.data.residualValue,
      depreciationMethod: parsed.data.depreciationMethod,
    });
    return NextResponse.json({ adjustment, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
