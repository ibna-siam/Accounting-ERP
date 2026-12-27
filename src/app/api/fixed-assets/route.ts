import { NextResponse } from "next/server";
import { z } from "zod";
import { DEPRECIATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createFixedAssetDraft, listFixedAssets } from "@/server/fixed-assets/assets-service";

const createAssetSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  acquisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  depreciationStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  currencyCode: z.string().trim().length(3).optional(),
  acquisitionCost: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().positive()]),
  residualValue: z.union([z.string().regex(/^\d+(\.\d{1,4})?$/), z.number().nonnegative()]).optional(),
  usefulLifeMonths: z.number().int().positive().max(1200).optional(),
  depreciationMethod: z.enum(DEPRECIATION_METHODS).optional(),
  decliningRatePercent: z.string().nullable().optional(),
  prorationPolicy: z.enum(["FULL_MONTH", "EXACT_DAYS"]).optional(),
  location: z.string().max(160).nullable().optional(),
  department: z.string().max(160).nullable().optional(),
  serialNumber: z.string().max(120).nullable().optional(),
  manufacturer: z.string().max(120).nullable().optional(),
  model: z.string().max(120).nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  sourceBillId: z.string().uuid().nullable().optional(),
  sourceBillLineId: z.string().uuid().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("fixed_assets.view", { organizationId, companyId });
    const assets = await listFixedAssets({
      companyId,
      status: url.searchParams.get("status") ?? undefined,
      categoryId: url.searchParams.get("categoryId") ?? undefined,
    });

    return NextResponse.json({ assets, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = createAssetSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid fixed asset payload.");
    }

    const ctx = await requirePermission("fixed_assets.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const asset = await createFixedAssetDraft({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ asset, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
