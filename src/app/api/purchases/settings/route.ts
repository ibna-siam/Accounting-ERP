import { NextResponse } from "next/server";
import { z } from "zod";
import { TAX_TREATMENTS } from "@/lib/db/schema";
import { toErrorPayload, ValidationError } from "@/lib/errors";
import { resolveCorrelationId } from "@/lib/utils/correlation";
import { requirePermission } from "@/server/auth/guards";
import {
  createPurchaseTaxRate,
  getOrInitPurchaseSettings,
  listPurchaseTaxRates,
  updatePurchaseSettings,
} from "@/server/purchases/settings-service";

const updateSettingsSchema = z.object({
  action: z.literal("update_settings").default("update_settings"),
  organizationId: z.string().uuid(),
  companyId: z.string().uuid(),
  defaultApAccountId: z.string().uuid().nullable().optional(),
  defaultExpenseAccountId: z.string().uuid().nullable().optional(),
  defaultInputTaxAccountId: z.string().uuid().nullable().optional(),
  defaultPaymentTermsDays: z.number().int().min(0).max(365).optional(),
  billPrefix: z.string().trim().min(1).max(24).optional(),
  supplierCreditNotePrefix: z.string().trim().min(1).max(24).optional(),
  paymentPrefix: z.string().trim().min(1).max(24).optional(),
  receiptPrefix: z.string().trim().min(1).max(24).optional(),
  defaultCurrency: z.string().trim().length(3).optional(),
  defaultTaxTreatment: z.enum(TAX_TREATMENTS).optional(),
  defaultFooter: z.string().max(2000).nullable().optional(),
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

    await requirePermission("purchases.settings.view", { organizationId, companyId });

    const [settings, taxRates] = await Promise.all([
      getOrInitPurchaseSettings(companyId),
      listPurchaseTaxRates(companyId),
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
      throw new ValidationError("Invalid purchase settings payload.");
    }

    const ctx = await requirePermission("purchases.settings.manage", {
      organizationId: parsed.data.organizationId,
      companyId: parsed.data.companyId,
    });

    if (parsed.data.action === "create_tax_rate") {
      const taxRate = await createPurchaseTaxRate({
        ...parsed.data,
        actorUserId: ctx.user.id,
      });
      return NextResponse.json({ taxRate, correlationId }, { status: 201 });
    }

    const settings = await updatePurchaseSettings({
      ...parsed.data,
      actorUserId: ctx.user.id,
    });
    return NextResponse.json({ settings, correlationId });
  } catch (err) {
    const res = toErrorPayload(err, correlationId);
    return NextResponse.json(res.body, { status: res.status });
  }
}
