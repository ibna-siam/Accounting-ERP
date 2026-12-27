import { NextResponse } from "next/server";
import { z } from "zod";
import { INVENTORY_VALUATION_METHODS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createCategory,
  createUnit,
  createWarehouse,
  getOrInitInventorySettings,
  listCategories,
  listUnits,
  listWarehouses,
  updateInventorySettings,
} from "@/server/inventory/master-service";

const masterActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_settings"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    inventoryEnabled: z.boolean().optional(),
    defaultValuationMethod: z.enum(INVENTORY_VALUATION_METHODS).optional(),
    defaultWarehouseId: z.string().uuid().optional().nullable(),
    allowNegativeStock: z.boolean().optional(),
    requireAdjustmentApproval: z.boolean().optional(),
    defaultInventoryAssetAccountId: z.string().uuid().optional().nullable(),
    defaultCogsAccountId: z.string().uuid().optional().nullable(),
    defaultSalesAccountId: z.string().uuid().optional().nullable(),
    defaultAdjustmentAccountId: z.string().uuid().optional().nullable(),
    defaultOpeningEquityAccountId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("create_unit"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(1).max(20),
    name: z.string().trim().min(1).max(100),
    symbol: z.string().trim().min(1).max(16),
    decimalPrecision: z.number().int().min(0).max(4).optional(),
    baseUnitId: z.string().uuid().optional().nullable(),
    conversionFactor: z.union([z.string(), z.number()]).optional(),
  }),
  z.object({
    action: z.literal("create_category"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(1).max(32),
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(500).optional().nullable(),
    parentCategoryId: z.string().uuid().optional().nullable(),
    defaultInventoryAccountId: z.string().uuid().optional().nullable(),
    defaultCogsAccountId: z.string().uuid().optional().nullable(),
    defaultSalesAccountId: z.string().uuid().optional().nullable(),
    defaultPurchaseAccountId: z.string().uuid().optional().nullable(),
  }),
  z.object({
    action: z.literal("create_warehouse"),
    organizationId: z.string().uuid(),
    companyId: z.string().uuid(),
    code: z.string().trim().min(1).max(32),
    name: z.string().trim().min(1).max(120),
    address: z.string().trim().max(400).optional().nullable(),
    contactName: z.string().trim().max(120).optional().nullable(),
    contactPhone: z.string().trim().max(50).optional().nullable(),
    isDefault: z.boolean().optional(),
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

    await requirePermission("inventory.view", { organizationId, companyId });

    const [settings, units, categories, warehouses] = await Promise.all([
      getOrInitInventorySettings(companyId),
      listUnits(companyId),
      listCategories(companyId),
      listWarehouses(companyId),
    ]);

    return NextResponse.json({ settings, units, categories, warehouses, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}

export async function POST(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const body = await request.json().catch(() => null);
    const parsed = masterActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid inventory master data payload.");
    }

    const d = parsed.data;
    if (d.action === "update_settings") {
      const ctx = await requirePermission("inventory.settings.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const settings = await updateInventorySettings({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ settings, correlationId });
    }

    if (d.action === "create_unit") {
      const ctx = await requirePermission("inventory.units.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const unit = await createUnit({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ unit, correlationId }, { status: 201 });
    }

    if (d.action === "create_category") {
      const ctx = await requirePermission("inventory.categories.manage", {
        organizationId: d.organizationId,
        companyId: d.companyId,
      });
      const category = await createCategory({ ...d, actorUserId: ctx.user.id });
      return NextResponse.json({ category, correlationId }, { status: 201 });
    }

    const ctx = await requirePermission("inventory.warehouses.manage", {
      organizationId: d.organizationId,
      companyId: d.companyId,
    });
    const warehouse = await createWarehouse({ ...d, actorUserId: ctx.user.id });
    return NextResponse.json({ warehouse, correlationId }, { status: 201 });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
