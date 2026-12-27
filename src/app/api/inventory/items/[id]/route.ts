import { NextResponse } from "next/server";
import { z } from "zod";
import { INVENTORY_VALUATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { getInventoryItemDetail, updateInventoryItem } from "@/server/inventory/master-service";

const updateItemSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  valuationMethod: z.enum(INVENTORY_VALUATION_METHODS).optional(),
  reorderThreshold: z.union([z.string(), z.number()]).optional(),
  reorderQuantity: z.union([z.string(), z.number()]).optional(),
  defaultCost: z.union([z.string(), z.number()]).optional(),
  sellingPrice: z.union([z.string(), z.number()]).optional(),
  isActive: z.boolean().optional(),
});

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

    await requirePermission("inventory.view", { organizationId, companyId });
    const detail = await getInventoryItemDetail({ companyId, itemId: id });
    return NextResponse.json({ ...detail, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory item update payload.");
    }

    const ctx = await requirePermission("inventory.update", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const item = await updateInventoryItem({
      ...parsed.data,
      itemId: id,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ item, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
