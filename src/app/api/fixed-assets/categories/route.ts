import { NextResponse } from "next/server";
import { z } from "zod";
import { DEPRECIATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  archiveAssetCategory,
  createAssetCategory,
  listAssetCategories,
} from "@/server/fixed-assets/categories-service";

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(1).max(32),
    name: z.string().trim().min(1).max(160),
    description: z.string().max(1000).nullable().optional(),
    assetAccountId: z.string().uuid(),
    accumulatedDepreciationAccountId: z.string().uuid(),
    depreciationExpenseAccountId: z.string().uuid(),
    disposalGainAccountId: z.string().uuid(),
    disposalLossAccountId: z.string().uuid(),
    defaultDepreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
    defaultUsefulLifeMonths: z.number().int().positive().max(1200).optional(),
    defaultDecliningRatePercent: z.string().nullable().optional(),
    defaultResidualPercent: z.string().optional(),
    capitalizationThreshold: z.string().optional(),
  }),
  z.object({
    action: z.literal("archive"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    categoryId: z.string().uuid(),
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

    await requirePermission("fixed_assets.categories.view", { organizationId, companyId });
    const categories = await listAssetCategories(companyId);

    return NextResponse.json({ categories, correlationId });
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
      throw new ValidationError("Invalid asset category payload.");
    }

    const ctx = await requirePermission("fixed_assets.categories.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    if (parsed.data.action === "archive") {
      const category = await archiveAssetCategory({
        organizationId: parsed.data.organizationId,
        companyId: parsed.data.companyId,
        categoryId: parsed.data.categoryId,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ category, correlationId });
    }

    const category = await createAssetCategory({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ category, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
