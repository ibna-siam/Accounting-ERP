import { NextResponse } from "next/server";
import { z } from "zod";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createSalesTaxRate,
  getOrInitSalesSettings,
  listSalesTaxRates,
  updateSalesSettings,
} from "@/server/sales/settings-service";

const updateSettingsSchema = z.object({
  action: z.literal("update_settings").default("update_settings"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  defaultSalesAccountId: z.string().uuid().nullable().optional(),
  defaultArAccountId: z.string().uuid().nullable().optional(),
  defaultTaxPayableAccountId: z.string().uuid().nullable().optional(),
  defaultPaymentTermsDays: z.number().int().min(0).max(365).optional(),
  invoicePrefix: z.string().trim().min(1).max(24).optional(),
  estimatePrefix: z.string().trim().min(1).max(24).optional(),
  creditNotePrefix: z.string().trim().min(1).max(24).optional(),
  defaultCurrency: z.string().trim().length(3).optional(),
  defaultFooter: z.string().max(2000).nullable().optional(),
  defaultTemplate: z.string().trim().min(1).max(40).optional(),
});

const createTaxRateSchema = z.object({
  action: z.literal("create_tax_rate"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
  ratePercent: z.string().regex(/^\d+(\.\d{1,4})?$/),
  taxAccountId: z.string().uuid(),
});

const postSchema = z.union([createTaxRateSchema, updateSettingsSchema]);

export async function GET(request: Request) {
  const correlationId = resolveCorrelationId(request.headers);
  try {
    const url = new URL(request.url);
    const organizationId = url.searchParams.get("organizationId") ?? "";
    const companyId = url.searchParams.get("companyId") ?? "";
    if (!organizationId || !companyId) {
      throw new ValidationError("organizationId and companyId are required.");
    }

    await requirePermission("sales_settings.view", { organizationId, companyId });

    const [settings, taxRates] = await Promise.all([
      getOrInitSalesSettings(companyId),
      listSalesTaxRates(companyId),
    ]);

    return NextResponse.json({ settings, taxRates, correlationId });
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
      throw new ValidationError("Invalid sales settings payload.");
    }

    const ctx = await requirePermission("sales_settings.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    if (parsed.data.action === "create_tax_rate") {
      const taxRate = await createSalesTaxRate({
        ...parsed.data,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ taxRate, correlationId }, { status: 201 });
    }

    const settings = await updateSalesSettings({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ settings, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
