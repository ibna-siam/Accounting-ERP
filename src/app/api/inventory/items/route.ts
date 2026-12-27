import { NextResponse } from "next/server";
import { z } from "zod";
import { INVENTORY_ITEM_TYPES, INVENTORY_VALUATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import { createInventoryItem, listInventoryItems } from "@/server/inventory/master-service";

const createItemSchema = z.object({
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional().nullable(),
  itemType: z.enum(INVENTORY_ITEM_TYPES).default("INVENTORY"),
  valuationMethod: z.enum(INVENTORY_VALUATION_METHODS).optional(),
  categoryId: z.string().uuid().optional().nullable(),
  baseUnitId: z.string().uuid().optional().nullable(),
  baseUnitCode: z.string().trim().min(1).max(20).optional(),
  barcode: z.string().trim().max(100).optional().nullable(),
  manufacturer: z.string().trim().max(120).optional().nullable(),
  model: z.string().trim().max(120).optional().nullable(),
  inventoryAssetAccountId: z.string().uuid().optional().nullable(),
  cogsAccountId: z.string().uuid().optional().nullable(),
  salesRevenueAccountId: z.string().uuid().optional().nullable(),
  purchaseExpenseAccountId: z.string().uuid().optional().nullable(),
  preferredSupplierId: z.string().uuid().optional().nullable(),
  reorderThreshold: z.union([z.string(), z.number()]).optional(),
  reorderQuantity: z.union([z.string(), z.number()]).optional(),
  defaultCost: z.union([z.string(), z.number()]).optional(),
  sellingPrice: z.union([z.string(), z.number()]).optional(),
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

    await requirePermission("inventory.view", { organizationId, companyId });

    const itemTypeParam = url.searchParams.get("itemType") ?? undefined;
    const itemType =
      itemTypeParam && (INVENTORY_ITEM_TYPES as readonly string[]).includes(itemTypeParam)
        ? (itemTypeParam as (typeof INVENTORY_ITEM_TYPES)[number])
        : undefined;

    const items = await listInventoryItems({
      companyId,
      itemType,
      categoryId: url.searchParams.get("categoryId") ?? undefined,
      activeOnly: url.searchParams.get("activeOnly") === "true",
      search: url.searchParams.get("search") ?? undefined,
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
    const parsed = createItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory item payload.");
    }

    const ctx = await requirePermission("inventory.create", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    const item = await createInventoryItem({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });

    return NextResponse.json({ item, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
